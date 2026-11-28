# MediSphere — Current Software Architecture

**Document purpose:** Describe the implemented MediSphere system for project review and development.  
**Last reviewed:** 28 November 2026  
**Implementation source of truth:** `Backend/server.js`, `Backend/routes/`, `Backend/models/index.js`, and `Frontend/`.

> This document describes the current Node.js, Express, Sequelize, and MySQL implementation. Earlier FastAPI/SQLite design notes have been superseded.

## 1. System Overview

MediSphere is a browser-based healthcare platform with separate experiences for patients, doctors, pharmacies, and administrators. The patient experience is a static HTML/CSS/JavaScript single-page application. The other role dashboards are also served as static pages. A Node.js/Express server serves these pages and exposes JSON REST APIs. Sequelize maps application models to the MySQL database named `medisphere`.

The main patient experience supports account access, health dashboard and profile, vitals, AI health guidance, doctor search and appointment booking, pharmacy catalogue and medicine orders, reminders, and consultation history. The Pharmacy Dashboard manages catalogue items and incoming orders. Doctor and Admin dashboards provide their respective role workflows.

The visible patient interface is currently English. The data model retains Arabic and Turkish text fields for some catalog content, and the AI route has language prompts for English, Arabic, and Turkish.

## 2. Architecture at a Glance

```mermaid
flowchart LR
    P[Patient browser<br/>Frontend/app] -->|HTTPS or local HTTP, JSON REST| API[Express API<br/>Backend/server.js]
    PH[Pharmacy browser<br/>Frontend/pharmacy] -->|JSON REST| API
    DR[Doctor browser<br/>Frontend/doctor] -->|JSON REST| API
    AD[Admin browser<br/>Frontend/admin] -->|JSON REST| API
    API --> R[Route modules<br/>auth, doctors, appointments,<br/>pharmacy, AI, users, admin, etc.]
    R --> M[Sequelize models<br/>validation and data access]
    M --> DB[(MySQL<br/>medisphere)]
    R -. optional .-> GEM[Google Gemini API]
    R -. optional .-> CLOUD[Cloudinary uploads]
    R -. optional .-> MAIL[SMTP or Resend email]
```

### Main layers

| Layer | Implementation | Responsibility |
|---|---|---|
| Browser UI | Static HTML, CSS, and JavaScript under `Frontend/` | Patient SPA and role dashboards; sends API requests and renders results. |
| HTTP/API | Express in `Backend/server.js` | REST routes, request parsing, authentication middleware, and static-file serving. |
| Application/domain | Modules in `Backend/routes/`, `Backend/services/`, and `Backend/jobs/` | Authentication, booking, orders, profile and health data, AI requests, and integrations. |
| Persistence | Sequelize models in `Backend/models/` and MySQL | Stores accounts, appointments, medicines, orders, reminders, and related records. |
| External services | Gemini, Cloudinary, optional email provider | AI responses, optional image uploads, and configured email delivery. |

## 3. Logical View

### 3.1 Roles

- **Patient:** Uses the main portal to manage profile and health information, consult the AI assistant, book doctors, order medicines, and manage reminders.
- **Doctor:** Uses the doctor portal and doctor-specific API routes to view and manage assigned consultation records.
- **Pharmacy:** Uses the Pharmacy Dashboard to maintain its medicine inventory and process incoming orders.
- **Admin:** Uses the Admin Dashboard to view system summaries and manage doctor and pharmacy verification.

Patient/admin records are stored in `users`; doctors and pharmacies have separate tables because they have different profile fields and workflows.

### 3.2 Data model

```mermaid
erDiagram
    USER ||--o{ APPOINTMENT : books
    DOCTOR ||--o{ APPOINTMENT : receives
    USER ||--o{ ORDER : places
    PHARMACY ||--o{ ORDER : receives
    PHARMACY ||--o{ MEDICINE : lists
    USER ||--|| HEALTH_PROFILE : owns
    USER ||--o{ REMINDER : configures
    USER ||--o{ CHAT_MESSAGE : sends_or_receives
    USER ||--o{ NOTIFICATION : receives
    USER ||--o{ SUBSCRIPTION : starts
    DOCTOR ||--o{ SUBSCRIPTION : provides
```

The principal MySQL tables are:

| Table | Stored information |
|---|---|
| `users` | Patient and admin accounts, contact/profile fields, role, and session data. |
| `doctors` | Doctor identity, specialties, biography, availability, ratings, and verification status. |
| `pharmacies` | Pharmacy identity, address, delivery settings, role, and verification status. |
| `appointments` | Patient/doctor IDs, date, time, consultation type, status, fee, and report data. |
| `medicines` | Product name, category, price, stock, prescription requirement, image, and owning pharmacy ID. |
| `orders` | Patient ID, receiving pharmacy ID, item snapshot, total, delivery address, and status. |
| `health_profiles` | Patient vitals, allergies, conditions, and medications. |
| `reminders` | Patient medication reminders, times, display details, and active state. |
| `chat_messages` | AI conversation messages and language. |
| `notifications` | Notification type, text, read state, and optional metadata. |
| `subscriptions` | Patient/doctor plan, period, session counts, and status. |

Most primary keys are auto-incrementing integer IDs. Several variable-shaped fields, including order items and profile collections, use MySQL JSON columns. Sequelize associations describe application relationships; some are configured with constraints disabled, so the application manages those references rather than relying on MySQL foreign-key enforcement.

## 4. Process View

### 4.1 Doctor appointment

1. The patient browser requests the doctor catalogue and available slots.
2. The patient submits a booking request with doctor, date, time, and consultation type.
3. Express verifies the patient session, validates the booking, checks the selected doctor and slot, and creates an appointment record.
4. The patient and doctor dashboards retrieve appointments through their role-specific API views.

### 4.2 Pharmacy order

1. The patient browser loads medicines and adds selected catalogue items to its cart.
2. Checkout sends medicine IDs, quantities, and delivery address to `POST /api/pharmacy/order`.
3. The API validates stock and pharmacy ownership, decrements stock, and creates pending order records in a Sequelize transaction. Items are grouped by their medicine's pharmacy ID.
4. The Pharmacy Dashboard retrieves orders belonging to the signed-in pharmacy. The pharmacy can accept or reject pending orders.

### 4.3 AI assistance

The authenticated AI route records the user's message and recent conversation history, then calls the configured Gemini API. It tries a short model fallback chain for availability and returns a safe fallback response when generation is unavailable. The assistant is intended for general guidance; the prompt instructs it not to make definitive diagnoses and to direct serious cases to a real clinician.

## 5. Process and API Boundaries

All JSON API routes are mounted below `/api`:

| Route group | Base path | Main capability |
|---|---|---|
| Authentication | `/api/auth` | Patient, doctor, and pharmacy registration/login; refresh/logout; account recovery. |
| Doctors | `/api/doctors` | Doctor catalogue, availability, and appointment workflows. |
| Appointments | `/api/appointments` | Patient/doctor appointment list, details, report, rating, reschedule, and cancellation. |
| Pharmacy | `/api/pharmacy` | Public medicine catalogue; patient checkout; pharmacy inventory and incoming-order actions. |
| AI | `/api/ai` | Authenticated chat, conversation history, and history deletion. |
| Users | `/api/users` | Patient profile, health profile, and account history. |
| Reminders | `/api/reminders` | Reminder create, list, update, and delete. |
| Admin | `/api/admin` | Admin summary, user/doctor/appointment/order views, and doctor/pharmacy verification. |
| Notifications | `/api/notifications` | Notification list, read updates, and deletion. |
| Subscriptions | `/api/subscriptions` | Subscription plan and session record operations. |
| Uploads | `/api/upload` | Avatar, medicine image, and certificate image endpoints. |
| Health check | `/api/health` | Returns a lightweight server health response. |

Authentication and role checks are implemented in the relevant route groups. A short-lived JWT access token is sent as a Bearer token and the browser app keeps it in localStorage; a refresh token is stored in an HttpOnly cookie. Passwords are hashed with bcrypt before storage. Secrets and service credentials belong in `Backend/.env` and must not be committed to a public repository.

## 6. Development View

```text
Smart Pharmacy Management System 2.0/
├── Backend/
│   ├── config/       # Sequelize and MySQL connection setup
│   ├── jobs/         # Scheduled-job implementation
│   ├── middleware/   # Authentication and upload configuration
│   ├── models/       # Sequelize models and compatibility helpers
│   ├── routes/       # Express API route modules
│   ├── services/     # Email and external-service helpers
│   ├── server.js     # Express startup, route mounting, static pages, demo doctor seed
│   └── .env          # Local secrets and database settings (not for GitHub)
└── Frontend/
    ├── app/          # Main patient SPA: index.html, script.js, style.css
    ├── admin/        # Admin dashboard
    ├── doctor/       # Doctor dashboard
    ├── pharmacy/     # Pharmacy dashboard
    └── assets/        # Logo and local UI assets
```

The frontends are served directly by Express; the current main patient app does not require a separate frontend build command. The backend starts with:

```powershell
cd "C:\Smart Pharmacy Management System 2.0\Backend"
npm.cmd start
```

For local MySQL, `Backend/.env` selects the database. The current database name is `medisphere`; connection defaults are `127.0.0.1:3306` when host and port are not overridden.

## 7. Physical View

```mermaid
flowchart TB
    B[Web browser] -->|localhost:3000| N[Node.js / Express process]
    N -->|127.0.0.1:3306| SQL[(MySQL database: medisphere)]
    N -. configured API key .-> G[Google Gemini]
    N -. configured credentials .-> C[Cloudinary]
    N -. configured mail provider .-> E[SMTP / Resend]
    N --> F[Static Frontend files]
```

In the local development setup, XAMPP provides MySQL, Node.js runs the backend on port 3000, and the browser loads the patient portal at `/app/` plus the role pages at `/admin`, `/doctor`, and `/pharmacy`. Production deployment needs appropriate environment variables, HTTPS, secure database credentials, and configured external integrations.

### Configuration keys

The backend reads configuration from environment variables, including `PORT`, `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `GEMINI_API_KEY`, Cloudinary credentials, and optional email-provider settings. This document intentionally contains no secret values.

## 8. Quality Goals and Constraints

| Attribute | Current approach |
|---|---|
| Modifiability | API route modules and Sequelize models separate major feature areas; the browser UI is static and served independently from the API routes. |
| Usability | The main patient interface is English and groups healthcare functions in a single portal; separate dashboards support doctor, pharmacy, and admin workflows. |
| Data integrity | Order creation and stock decrement run in a database transaction; slot and request validation is performed in route handlers. |
| Security | Password hashing, signed JWTs, refresh cookies, and route-level role checks are implemented. Production should use HTTPS and strong environment secrets. |
| Availability | AI response handling includes model fallbacks and a user-facing fallback response. MySQL and external providers remain runtime dependencies for their respective features. |

### Implemented boundaries and known gaps

- Online payment processing is not implemented; order totals are stored, but no payment gateway is integrated.
- The pharmacy dashboard's prescriptions and delivery-tracking panels are placeholders.
- A reminder scheduler module exists, but it is not started from `Backend/server.js` in the current runtime.
- Some doctor, pharmacy, and medicine model fields retain Arabic/Turkish data for compatibility even though the main patient UI currently selects English.

## 9. Representative Scenarios

### Patient books a consultation

The patient signs in, selects a doctor and available time, submits a booking, and receives a persisted appointment. The doctor and patient can then view the appointment through their respective dashboards.

### Patient orders medicine

The patient selects medicines and submits checkout. The API checks stock and ownership, commits stock changes and pending orders together, and returns the created order. The matching pharmacy account sees the order and can accept or reject it.

### Administrator verifies a pharmacy

An administrator signs in, reviews pharmacy records from the Admin Dashboard, and uses the verification API to mark the selected pharmacy verified.
