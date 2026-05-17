package com.ibm.qa.autosuite.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/v1/users")
public class UserController {

    private static final String ALLOWED_EMAIL_DOMAIN = "@ibm.com";
    private static final int MAX_NAME_LEN = 100;
    private static final int MIN_NAME_LEN = 2;
    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$");
    private static final Set<String> PROVISIONING_ROLES = Set.of("SUPER_ADMIN", "ORG_ADMIN");
    private static final Set<String> ASSIGNABLE_ROLES = Set.of(
            "VIEWER", "DEVELOPER", "ANALYST", "TEAM_LEAD", "ORG_ADMIN");
    private static final Set<String> VALID_DEPTS = Set.of(
            "ENGINEERING", "PRODUCT", "DESIGN", "QA", "DEVOPS",
            "SECURITY", "COMPLIANCE", "FINANCE", "HR", "EXECUTIVE");

    private record TokenClaims(String userId, String role, String email) {}
    private record ProvisionRequest(String email, String displayName, String role,
                                     String department, Boolean mfaEnabled, Map<String, String> metadata) {}
    private record ProvisionedUser(String id, String email, String displayName, String role,
                                    String department, boolean mfaEnabled, String provisionedBy,
                                    Instant provisionedAt, Map<String, String> metadata) {}
    private record ErrorResponse(boolean success, String error, String message, String timestamp) {}
    private record SuccessResponse(boolean success, String message, Object data, String timestamp) {}

    private static final Map<String, TokenClaims> MOCK_TOKEN_STORE = Map.of(
            "sa_token_001", new TokenClaims("usr_admin_001", "SUPER_ADMIN", "admin@ibm.com"),
            "oa_token_002", new TokenClaims("usr_orgadmin_002", "ORG_ADMIN", "orgadmin@ibm.com"),
            "dev_token_003", new TokenClaims("usr_dev_003", "DEVELOPER", "dev@ibm.com"),
            "viewer_token_004", new TokenClaims("usr_viewer_004", "VIEWER", "viewer@ibm.com"));

    private final ConcurrentHashMap<String, ProvisionedUser> userDatabase = new ConcurrentHashMap<>();

    /**
     * Provisions a new enterprise user account.
     * Enforces Bearer auth, RBAC, @ibm.com domain policy, and duplicate checks.
     *
     * @param authHeader  Authorization header with Bearer token
     * @param request     Provisioning payload
     * @return 201 on success, or 400/401/403/409 on validation/auth failures
     */
    @PostMapping("/provision")
    public ResponseEntity<?> provisionUser(
            @RequestHeader(value = "Authorization", required = false) String authHeader,
            @RequestBody(required = false) ProvisionRequest request) {

        String ts = Instant.now().toString();

        // Step 1: Auth header presence
        if (authHeader == null || authHeader.isBlank()) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(
                    new ErrorResponse(false, "MISSING_AUTH_HEADER",
                            "Authorization header is required. Provide a Bearer token.", ts));
        }

        // Step 2: Bearer format
        if (!authHeader.startsWith("Bearer ") || authHeader.length() <= 7) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(
                    new ErrorResponse(false, "MALFORMED_AUTH_HEADER",
                            "Authorization header must follow: Bearer <token>", ts));
        }

        String token = authHeader.substring(7).trim();
        TokenClaims claims = MOCK_TOKEN_STORE.get(token);

        // Step 3: Token validation
        if (claims == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(
                    new ErrorResponse(false, "INVALID_TOKEN",
                            "The provided token is invalid, expired, or revoked.", ts));
        }

        // Step 4: RBAC check
        if (!PROVISIONING_ROLES.contains(claims.role())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(
                    new ErrorResponse(false, "INSUFFICIENT_PRIVILEGES",
                            String.format("Requires %s role. Your role: %s",
                                    PROVISIONING_ROLES, claims.role()), ts));
        }

        // Step 5: Body presence
        if (request == null) {
            return ResponseEntity.badRequest().body(
                    new ErrorResponse(false, "EMPTY_PAYLOAD",
                            "Request body is required with email, displayName, role, department.", ts));
        }

        // Step 6: Required fields
        List<String> missing = new ArrayList<>();
        if (request.email() == null || request.email().isBlank()) missing.add("email");
        if (request.displayName() == null || request.displayName().isBlank()) missing.add("displayName");
        if (request.role() == null || request.role().isBlank()) missing.add("role");
        if (request.department() == null || request.department().isBlank()) missing.add("department");
        if (!missing.isEmpty()) {
            return ResponseEntity.badRequest().body(
                    new ErrorResponse(false, "MISSING_REQUIRED_FIELDS",
                            "Required: " + String.join(", ", missing), ts));
        }

        // Step 7: Email format
        String email = request.email().trim().toLowerCase();
        if (!EMAIL_PATTERN.matcher(email).matches()) {
            return ResponseEntity.badRequest().body(
                    new ErrorResponse(false, "INVALID_EMAIL_FORMAT",
                            "Email does not conform to a valid format.", ts));
        }

        // Step 8: Domain policy
        if (!email.endsWith(ALLOWED_EMAIL_DOMAIN)) {
            return ResponseEntity.badRequest().body(
                    new ErrorResponse(false, "DOMAIN_POLICY_VIOLATION",
                            String.format("Only %s emails allowed. Got: %s",
                                    ALLOWED_EMAIL_DOMAIN, email), ts));
        }

        // Step 9: Name length
        String name = request.displayName().trim();
        if (name.length() < MIN_NAME_LEN || name.length() > MAX_NAME_LEN) {
            return ResponseEntity.badRequest().body(
                    new ErrorResponse(false, "DISPLAY_NAME_LENGTH_VIOLATION",
                            String.format("Name must be %d-%d chars. Got: %d",
                                    MIN_NAME_LEN, MAX_NAME_LEN, name.length()), ts));
        }

        // Step 10: Role validation
        String role = request.role().trim().toUpperCase();
        if (!ASSIGNABLE_ROLES.contains(role)) {
            return ResponseEntity.badRequest().body(
                    new ErrorResponse(false, "INVALID_ROLE",
                            String.format("'%s' not assignable. Valid: %s",
                                    request.role(), ASSIGNABLE_ROLES), ts));
        }

        // Step 11: Department validation
        String dept = request.department().trim().toUpperCase();
        if (!VALID_DEPTS.contains(dept)) {
            return ResponseEntity.badRequest().body(
                    new ErrorResponse(false, "INVALID_DEPARTMENT",
                            String.format("'%s' not recognized. Valid: %s",
                                    request.department(), VALID_DEPTS), ts));
        }

        // Step 12: Duplicate check
        if (userDatabase.containsKey(email)) {
            ProvisionedUser existing = userDatabase.get(email);
            return ResponseEntity.status(HttpStatus.CONFLICT).body(
                    new ErrorResponse(false, "DUPLICATE_RESOURCE",
                            String.format("User '%s' exists (ID: %s, since: %s).",
                                    email, existing.id(), existing.provisionedAt()), ts));
        }

        // Step 13: Provision
        String userId = "usr_" + UUID.randomUUID().toString().substring(0, 8);
        boolean mfa = request.mfaEnabled() != null ? request.mfaEnabled() : true;
        ProvisionedUser user = new ProvisionedUser(userId, email, name, role, dept, mfa,
                claims.userId(), Instant.now(), request.metadata() != null ? request.metadata() : Map.of());
        userDatabase.put(email, user);

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("userId", user.id());
        data.put("email", user.email());
        data.put("displayName", user.displayName());
        data.put("role", user.role());
        data.put("department", user.department());
        data.put("mfaEnabled", user.mfaEnabled());
        data.put("provisionedBy", user.provisionedBy());
        data.put("provisionedAt", user.provisionedAt().toString());

        return ResponseEntity.status(HttpStatus.CREATED).body(
                new SuccessResponse(true, "User provisioned successfully.", data, ts));
    }

    @GetMapping("/health")
    public ResponseEntity<?> healthCheck() {
        Map<String, Object> h = new LinkedHashMap<>();
        h.put("status", "UP");
        h.put("service", "UserController");
        h.put("provisionedUserCount", userDatabase.size());
        h.put("timestamp", Instant.now().toString());
        return ResponseEntity.ok(h);
    }
}