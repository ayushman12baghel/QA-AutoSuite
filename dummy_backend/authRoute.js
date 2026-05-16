const express = require('express');
const router = express.Router();

// Real logic for the AI to test
router.post('/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required' });
    }
    if (username === 'admin' && password === 'admin123') {
        return res.status(200).json({ token: 'fake-jwt-token-789' });
    }
    return res.status(401).json({ error: 'Invalid credentials' });
});

module.exports = router;