# Auth Testing Playbook (email/password JWT)

Step 1: MongoDB Verification
mongosh --eval "use('test_database'); db.users.findOne({email:'test.user@example.com'},{password_hash:1})"
Verify: bcrypt hash starts with $2b$; indexes users.email (unique), login_attempts.identifier, password_reset_tokens.expires_at (TTL).

Step 2: API Testing
curl -c cookies.txt -X POST $API/api/auth/login -H "Content-Type: application/json" -d '{"email":"test.user@example.com","password":"TestPass123!"}'
curl -b cookies.txt $API/api/auth/me
Login returns the user and sets access_token + refresh_token cookies.

Step 3: Browser
Log in through the form on / (data-testid auth-email-input, auth-password-input, auth-submit-btn).
