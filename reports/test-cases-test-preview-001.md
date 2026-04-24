# Test Cases

Generated: 2026-04-24T06:55:53.201Z
Total: **25** test cases

Distribution: functional: 5 | api: 6 | boundary: 5 | exception: 3 | ui: 3 | regression: 3

---

## Functional Tests (5)

### TC-FUNC-001: User can login with valid credentials

| Field | Value |
|-------|-------|
| Priority | critical |
| Feature | F-001 |
| Tags | functional, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-FUNC-002: Dashboard loads after login

| Field | Value |
|-------|-------|
| Priority | high |
| Feature | F-001 |
| Tags | functional, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-FUNC-003: Create user with valid data returns 201

| Field | Value |
|-------|-------|
| Priority | high |
| Feature | F-001 |
| Tags | functional, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-FUNC-004: Create user with duplicate email returns 409

| Field | Value |
|-------|-------|
| Priority | high |
| Feature | F-001 |
| Tags | functional, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-FUNC-005: User list filters by role

| Field | Value |
|-------|-------|
| Priority | medium |
| Feature | F-001 |
| Tags | functional, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

## Api Tests (6)

### TC-API-001: POST /auth/login returns 200 with token

| Field | Value |
|-------|-------|
| Priority | critical |
| Feature | F-001 |
| Tags | api, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-API-002: POST /auth/login with invalid password returns 401

| Field | Value |
|-------|-------|
| Priority | high |
| Feature | F-001 |
| Tags | api, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-API-003: GET /users with no auth returns 401

| Field | Value |
|-------|-------|
| Priority | high |
| Feature | F-001 |
| Tags | api, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-API-004: GET /users returns paginated list

| Field | Value |
|-------|-------|
| Priority | medium |
| Feature | F-001 |
| Tags | api, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-API-005: GET /dashboard/stats returns metrics

| Field | Value |
|-------|-------|
| Priority | medium |
| Feature | F-001 |
| Tags | api, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-API-006: DELETE /users/:id returns 204

| Field | Value |
|-------|-------|
| Priority | medium |
| Feature | F-001 |
| Tags | api, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

## Boundary Tests (5)

### TC-BOUND-001: Login with username at max length (50 chars)

| Field | Value |
|-------|-------|
| Priority | medium |
| Feature | F-001 |
| Tags | boundary, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-BOUND-002: Login with empty username

| Field | Value |
|-------|-------|
| Priority | high |
| Feature | F-001 |
| Tags | boundary, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-BOUND-003: Login with password at min length (8 chars)

| Field | Value |
|-------|-------|
| Priority | medium |
| Feature | F-001 |
| Tags | boundary, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-BOUND-004: User search with special characters

| Field | Value |
|-------|-------|
| Priority | medium |
| Feature | F-001 |
| Tags | boundary, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-BOUND-005: Login with 1000-char password

| Field | Value |
|-------|-------|
| Priority | low |
| Feature | F-001 |
| Tags | boundary, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

## Exception Tests (3)

### TC-EXC-001: Login with SQL injection in username

| Field | Value |
|-------|-------|
| Priority | critical |
| Feature | F-001 |
| Tags | exception, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-EXC-002: Login with XSS payload in password field

| Field | Value |
|-------|-------|
| Priority | critical |
| Feature | F-001 |
| Tags | exception, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-EXC-003: API returns 500 on malformed JSON body

| Field | Value |
|-------|-------|
| Priority | low |
| Feature | F-001 |
| Tags | exception, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

## Ui Tests (3)

### TC-UI-001: Login form shows validation on submit empty

| Field | Value |
|-------|-------|
| Priority | high |
| Feature | F-001 |
| Tags | ui, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-UI-002: Login redirects to dashboard on success

| Field | Value |
|-------|-------|
| Priority | critical |
| Feature | F-001 |
| Tags | ui, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-UI-003: User form shows field errors on invalid email

| Field | Value |
|-------|-------|
| Priority | medium |
| Feature | F-001 |
| Tags | ui, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

## Regression Tests (3)

### TC-REG-001: Logout invalidates session token

| Field | Value |
|-------|-------|
| Priority | critical |
| Feature | F-001 |
| Tags | regression, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-REG-002: Deactivated user cannot login

| Field | Value |
|-------|-------|
| Priority | high |
| Feature | F-001 |
| Tags | regression, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

### TC-REG-003: Session cookie has Secure flag

| Field | Value |
|-------|-------|
| Priority | high |
| Feature | F-001 |
| Tags | regression, auto-generated |
| Destructive | No |

**Steps:**

1. **apiCall** `/api/test` _(Execute test step)_

**Expected Result:** Test passes successfully

---

