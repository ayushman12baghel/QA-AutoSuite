"""
Payment Service — Enterprise Financial Transaction Processor

FastAPI endpoint for processing credit card payments with:
  - Idempotency key enforcement to prevent double-charging
  - Credit card number validation via Luhn algorithm simulation
  - CVV format validation (3-4 digit enforcement)
  - Expiry date validation (MM/YY format, future-date check)
  - Fraud detection threshold blocking ($10,000 limit)
  - Currency whitelist enforcement (USD, EUR, GBP, CAD, JPY)
  - Merchant category code validation

HTTP Status Codes:
  200 — Payment processed successfully
  400 — Validation error (missing/malformed fields)
  403 — Fraud detection block (amount exceeds threshold)
  409 — Duplicate transaction (idempotency key already used)
  422 — Unprocessable entity (card failed Luhn check)
"""

import re
import uuid
import hashlib
from datetime import datetime, timezone
from typing import Optional

from fastapi import FastAPI, Header, HTTPException, Request
from pydantic import BaseModel, Field, validator

# ---------------------------------------------------------------------------
# Application Initialization
# ---------------------------------------------------------------------------

app = FastAPI(
    title="QA-AutoSuite Payment Service",
    description="Enterprise-grade payment processing with fraud detection",
    version="1.0.0",
)

# ---------------------------------------------------------------------------
# Constants & Configuration
# ---------------------------------------------------------------------------

FRAUD_THRESHOLD_USD = 10_000.00
MINIMUM_CHARGE_AMOUNT = 0.50
MAXIMUM_CHARGE_AMOUNT = 999_999.99

SUPPORTED_CURRENCIES = {"USD", "EUR", "GBP", "CAD", "JPY"}

VALID_MCC_CODES = {
    "5411": "Grocery Stores",
    "5812": "Restaurants",
    "5999": "Miscellaneous Retail",
    "7011": "Hotels & Lodging",
    "4121": "Taxi & Rideshare",
    "5732": "Electronics Stores",
    "8011": "Medical Services",
    "8999": "Professional Services",
}

CARD_NUMBER_REGEX = re.compile(r"^\d{13,19}$")
CVV_REGEX = re.compile(r"^\d{3,4}$")
EXPIRY_REGEX = re.compile(r"^(0[1-9]|1[0-2])\/(\d{2})$")

# ---------------------------------------------------------------------------
# In-Memory Stores (simulated database)
# ---------------------------------------------------------------------------

processed_idempotency_keys: dict[str, dict] = {}
transaction_ledger: list[dict] = []

# ---------------------------------------------------------------------------
# Request / Response Models
# ---------------------------------------------------------------------------


class CardDetails(BaseModel):
    """Credit card information for payment processing."""
    number: str = Field(..., description="Card number (13-19 digits, no spaces)")
    cvv: str = Field(..., description="Card verification value (3-4 digits)")
    expiry: str = Field(..., description="Expiry date in MM/YY format")
    cardholder_name: str = Field(..., min_length=2, max_length=100,
                                  description="Name as printed on card")


class PaymentRequest(BaseModel):
    """Payment processing request payload."""
    amount: float = Field(..., gt=0, description="Charge amount")
    currency: str = Field(..., description="ISO 4217 currency code")
    card: CardDetails
    merchant_id: str = Field(..., min_length=5, max_length=50,
                              description="Merchant identifier")
    mcc_code: str = Field(..., description="Merchant Category Code")
    description: Optional[str] = Field(None, max_length=500,
                                        description="Transaction description")
    customer_email: Optional[str] = Field(None, description="Customer receipt email")

    @validator("currency")
    def validate_currency(cls, v):
        normalized = v.strip().upper()
        if normalized not in SUPPORTED_CURRENCIES:
            raise ValueError(
                f"Unsupported currency '{v}'. Supported: {SUPPORTED_CURRENCIES}"
            )
        return normalized


class PaymentResponse(BaseModel):
    """Successful payment response."""
    success: bool
    transaction_id: str
    amount: float
    currency: str
    status: str
    fraud_score: float
    timestamp: str


# ---------------------------------------------------------------------------
# Utility Functions
# ---------------------------------------------------------------------------


def luhn_check(card_number: str) -> bool:
    """
    Validates a credit card number using the Luhn algorithm.
    Returns True if the card number passes the checksum validation.
    """
    digits = [int(d) for d in card_number]
    digits.reverse()

    checksum = 0
    for i, digit in enumerate(digits):
        if i % 2 == 1:
            doubled = digit * 2
            checksum += doubled - 9 if doubled > 9 else doubled
        else:
            checksum += digit

    return checksum % 10 == 0


def calculate_fraud_score(amount: float, mcc_code: str, currency: str) -> float:
    """
    Simulates a fraud detection scoring engine.
    Returns a risk score between 0.0 (safe) and 1.0 (fraudulent).
    """
    score = 0.0

    # High-value transactions increase risk
    if amount > 5000:
        score += 0.3
    elif amount > 1000:
        score += 0.1

    # Certain merchant categories carry higher risk
    high_risk_mccs = {"4121", "8999"}
    if mcc_code in high_risk_mccs:
        score += 0.2

    # Non-USD currencies add slight risk
    if currency != "USD":
        score += 0.05

    return min(round(score, 2), 1.0)


def generate_transaction_id() -> str:
    """Generates a unique transaction identifier with txn_ prefix."""
    return f"txn_{uuid.uuid4().hex[:12]}"


def hash_idempotency_key(key: str) -> str:
    """Produces a SHA-256 hash of the idempotency key for storage."""
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------------------
# POST /process — Payment Processing Endpoint
# ---------------------------------------------------------------------------


@app.post("/process", response_model=PaymentResponse)
async def process_payment(
    payment: PaymentRequest,
    x_idempotency_key: Optional[str] = Header(None),
):
    """
    Processes a credit card payment transaction.

    Requires an X-Idempotency-Key header to prevent double-charging.
    Validates card details, enforces fraud thresholds, and records
    the transaction in the ledger.
    """

    timestamp = datetime.now(timezone.utc).isoformat()

    # ── Step 1: Idempotency key enforcement ──────────────────────────
    if not x_idempotency_key or x_idempotency_key.strip() == "":
        raise HTTPException(
            status_code=400,
            detail={
                "error": "MISSING_IDEMPOTENCY_KEY",
                "message": "X-Idempotency-Key header is required to prevent duplicate charges.",
                "timestamp": timestamp,
            },
        )

    key_hash = hash_idempotency_key(x_idempotency_key.strip())

    if key_hash in processed_idempotency_keys:
        existing = processed_idempotency_keys[key_hash]
        raise HTTPException(
            status_code=409,
            detail={
                "error": "DUPLICATE_TRANSACTION",
                "message": "This idempotency key has already been used.",
                "original_transaction_id": existing["transaction_id"],
                "original_timestamp": existing["timestamp"],
                "timestamp": timestamp,
            },
        )

    # ── Step 2: Card number format validation ────────────────────────
    card_number = payment.card.number.replace(" ", "").replace("-", "")

    if not CARD_NUMBER_REGEX.match(card_number):
        raise HTTPException(
            status_code=400,
            detail={
                "error": "INVALID_CARD_FORMAT",
                "message": "Card number must be 13-19 digits with no letters or symbols.",
                "timestamp": timestamp,
            },
        )

    # ── Step 3: Luhn algorithm validation ────────────────────────────
    if not luhn_check(card_number):
        raise HTTPException(
            status_code=422,
            detail={
                "error": "CARD_LUHN_FAILURE",
                "message": "Card number failed checksum validation. Verify the number.",
                "timestamp": timestamp,
            },
        )

    # ── Step 4: CVV format validation ────────────────────────────────
    if not CVV_REGEX.match(payment.card.cvv):
        raise HTTPException(
            status_code=400,
            detail={
                "error": "INVALID_CVV",
                "message": "CVV must be 3 or 4 digits.",
                "timestamp": timestamp,
            },
        )

    # ── Step 5: Expiry date validation ───────────────────────────────
    expiry_match = EXPIRY_REGEX.match(payment.card.expiry)
    if not expiry_match:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "INVALID_EXPIRY_FORMAT",
                "message": "Expiry must be in MM/YY format.",
                "timestamp": timestamp,
            },
        )

    exp_month = int(expiry_match.group(1))
    exp_year = int(expiry_match.group(2)) + 2000
    now = datetime.now(timezone.utc)

    if exp_year < now.year or (exp_year == now.year and exp_month < now.month):
        raise HTTPException(
            status_code=400,
            detail={
                "error": "CARD_EXPIRED",
                "message": f"Card expired {expiry_match.group(0)}. Use a valid card.",
                "timestamp": timestamp,
            },
        )

    # ── Step 6: Amount range validation ──────────────────────────────
    if payment.amount < MINIMUM_CHARGE_AMOUNT:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "AMOUNT_BELOW_MINIMUM",
                "message": f"Minimum charge is ${MINIMUM_CHARGE_AMOUNT:.2f}.",
                "timestamp": timestamp,
            },
        )

    if payment.amount > MAXIMUM_CHARGE_AMOUNT:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "AMOUNT_EXCEEDS_MAXIMUM",
                "message": f"Maximum charge is ${MAXIMUM_CHARGE_AMOUNT:.2f}.",
                "timestamp": timestamp,
            },
        )

    # ── Step 7: MCC code validation ──────────────────────────────────
    if payment.mcc_code not in VALID_MCC_CODES:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "INVALID_MCC_CODE",
                "message": f"MCC '{payment.mcc_code}' not recognized. Valid: {list(VALID_MCC_CODES.keys())}",
                "timestamp": timestamp,
            },
        )

    # ── Step 8: Fraud detection ──────────────────────────────────────
    fraud_score = calculate_fraud_score(payment.amount, payment.mcc_code, payment.currency)

    if payment.amount > FRAUD_THRESHOLD_USD:
        raise HTTPException(
            status_code=403,
            detail={
                "error": "FRAUD_DETECTION_BLOCK",
                "message": f"Transaction of ${payment.amount:.2f} exceeds the "
                           f"${FRAUD_THRESHOLD_USD:.2f} fraud threshold. "
                           f"Manual review required.",
                "fraud_score": fraud_score,
                "threshold": FRAUD_THRESHOLD_USD,
                "timestamp": timestamp,
            },
        )

    # ── Step 9: Process payment ──────────────────────────────────────
    txn_id = generate_transaction_id()

    record = {
        "transaction_id": txn_id,
        "amount": payment.amount,
        "currency": payment.currency,
        "card_last_four": card_number[-4:],
        "merchant_id": payment.merchant_id,
        "mcc_code": payment.mcc_code,
        "fraud_score": fraud_score,
        "status": "COMPLETED",
        "timestamp": timestamp,
    }

    transaction_ledger.append(record)
    processed_idempotency_keys[key_hash] = record

    return PaymentResponse(
        success=True,
        transaction_id=txn_id,
        amount=payment.amount,
        currency=payment.currency,
        status="COMPLETED",
        fraud_score=fraud_score,
        timestamp=timestamp,
    )


# ---------------------------------------------------------------------------
# GET /health — Service Health Check
# ---------------------------------------------------------------------------


@app.get("/health")
async def health_check():
    """Returns service health status and transaction metrics."""
    return {
        "status": "healthy",
        "service": "PaymentService",
        "transactions_processed": len(transaction_ledger),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
