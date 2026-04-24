# Product Requirements Document
# Example: E-Commerce / SaaS Admin Portal

## Overview
A multi-tenant SaaS admin portal with user management, dashboard analytics, 
product catalog CRUD, order management, and role-based access control.

---

## Feature 1: Authentication & Authorization

### User Stories
- As a user, I can log in with username/password so that I can access the system
- As a user, I can log out and my session is invalidated
- As an admin, I can manage user roles (admin, editor, viewer)
- As a user, my session expires after 30 minutes of inactivity

### Acceptance Criteria
- Given valid credentials, When I submit login form, Then I am redirected to dashboard
- Given invalid credentials, When I submit login form, Then I see an error message
- Given empty credentials, When I submit login form, Then I see validation errors
- Given I am logged in, When I click logout, Then my session is destroyed
- Given I have viewer role, When I try to delete a record, Then I get 403 Forbidden

### API Endpoints
- POST /api/auth/login - { username, password } → { token, user }
- POST /api/auth/logout - invalidate session
- GET  /api/auth/me - return current user info
- POST /api/auth/refresh - refresh JWT token

### Data Constraints
- username: string, 3-50 chars, alphanumeric + underscore
- password: string, 8-128 chars, must contain number + letter
- email: valid email format, max 255 chars

### Risks
- SQL injection via login form
- Brute force attacks (should lock after 5 failed attempts)
- Session fixation
- JWT token leakage

---

## Feature 2: Dashboard & Analytics

### User Stories
- As an admin, I can view key metrics on the dashboard (total users, revenue, orders)
- As an admin, I can filter dashboard data by date range
- As an admin, I can export dashboard data as CSV

### Acceptance Criteria
- Given I am on the dashboard, Then I see total users, revenue, and order counts
- Given I select last 7 days, Then metrics update to reflect that period
- Given I click Export CSV, Then a CSV file downloads with current data

### API Endpoints
- GET /api/dashboard/stats?from=&to= - return aggregated metrics
- GET /api/dashboard/charts/revenue?period=7d|30d|90d
- GET /api/dashboard/export?format=csv

---

## Feature 3: User Management (CRUD)

### User Stories
- As an admin, I can create new users
- As an admin, I can edit user details and roles
- As an admin, I can deactivate/reactivate users
- As an admin, I can search and filter users

### Acceptance Criteria
- Given valid user data, When I submit create form, Then user is created with 201
- Given duplicate email, When I submit create form, Then I see "Email already exists" error
- Given I deactivate a user, Then they cannot log in
- Given I search by name, Then results filter in real-time

### API Endpoints
- GET    /api/users?page=&limit=&search=&role=
- POST   /api/users - create user
- GET    /api/users/:id
- PUT    /api/users/:id - update user
- DELETE /api/users/:id - soft delete
- PUT    /api/users/:id/activate
- PUT    /api/users/:id/deactivate

### Data Constraints
- name: string, 2-100 chars, required
- email: valid email, required, unique
- role: enum [admin, editor, viewer], required
- phone: optional, E.164 format

---

## Feature 4: Form Validation & Error Handling

### User Stories
- As a user, I see clear validation messages for invalid input
- As a user, I see friendly error pages for 404/500 errors
- As a user, form state is preserved if validation fails

### Acceptance Criteria
- Given required field is empty, Then I see "This field is required"
- Given invalid email format, Then I see "Please enter a valid email"
- Given server error, Then I see a friendly error message, not a stack trace
- Given 404 page, Then I see a "Page not found" message with a home link

### Risks
- XSS via user input fields
- Error messages exposing sensitive server info
- Form submission on network error (double-submit)
