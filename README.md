# FarmServe Hub



FarmServe Hub is a web application for managing smart-farm field service requests. Farmers can submit requests for irrigation, sensors, soil tests, pest scouting, and equipment services. Technicians can review requests and progress them through a defined workflow.



**Course:** CSE362c / CSE5531

**Semester:** Fall 2026

**Dependencies:** Zero external npm dependencies.



## Prerequisites



- Node.js **22.13 or newer**.

- Check your installed version using `node -v`.



## Run the application



```bash

npm start

```



Open: `http://127.0.0.1:3000`



To use a different port:



```bash

PORT=3100 npm start

```



Run the automated tests:



```bash

npm test

```



The current automated test suite contains **34 tests** covering API functionality, validation, business rules, security, client state, and accessibility.



The SQLite database is created and seeded automatically at `data/servicehub.db` on first start. Data persists across server restarts. Delete the database file to reset the demo data.



## Demo accounts



These accounts are for demonstration purposes only.



| Username | Password | Role |

|---|---|---|

| farmer1 | farmer123 | Farmer |

| farmer2 | farmer456 | Farmer |

| tech1 | tech123 | Technician |



Farmers can view and manage their own requests. Technicians can view requests and progress them through the workflow.



## Main user journeys



### J1: Browse and discover requests

- Sign in.

- Browse service requests.

- Search by text and filter by status or category.

- Select a request to view its details.



### J2: Create and submit a request

- Complete the new service request form.

- Submit the request.

- The server validates the submitted data.

- Valid requests are saved in SQLite and displayed in the application.

- Invalid inputs display field-specific validation errors.



### J3: Review and update requests

- Sign in using the technician account.

- Open a service request.

- Progress it through the workflow:

&#x20; `open → assigned → in_progress → resolved`.

- Provide a resolution note before resolving a request.



## API summary



| Method | Endpoint | Purpose |

|---|---|---|

| POST | `/api/login` | Authenticate a user |

| POST | `/api/logout` | End a session |

| GET | `/api/me` | Retrieve the current user |

| GET | `/api/requests` | Browse and filter requests |

| POST | `/api/requests` | Create a request |

| GET | `/api/requests/:id` | Retrieve request details |

| PATCH | `/api/requests/:id` | Update a request |

| DELETE | `/api/requests/:id` | Delete an eligible request |



### Business rules



- **BR-1:** Workflow steps cannot be skipped.

- **BR-2:** Resolving a request requires a resolution note.

- **BR-3:** A field can have a maximum of three active requests.



## Project structure



```text

FarmServe-Hub/

├── data/

├── docs/

├── evidence/

│   ├── http/

│   ├── quality/

│   ├── security/

│   ├── ui/

│   └── validation/

├── public/

├── test/

├── package.json

├── README.md

└── server.js

```



## Testing and submission evidence



The `evidence/` directory contains supporting project evidence:



- **HTTP:** API contract tests, request transcripts, server logs, and database persistence evidence.

- **UI:** screenshots of the three user journeys, validation errors, responsive layout, and compatibility checks.

- **Quality:** automated test results and diagnosis overview.

- **Security:** security and accessibility test results.

- **Validation:** validation and business-rule evidence.



### Reproducing the evidence



Run the automated tests:



```bash

npm test

```



Run the HTTP contract script:



```bash

bash evidence/http/contract.sh

```



Run the end-to-end UI journey:



```bash

python3 evidence/ui/e2e_journey.py

```



The UI journey requires Playwright:



```bash

pip install playwright

playwright install

```



The HTTP contract script and UI journey may require the application to be running on the configured port. Check their instructions before execution.



## Documentation



Additional project documentation is available in `docs/`:



- `CHECKLISTS.md`

- `DEFECTS.md`

- `DEMO_SCRIPT.md`



## Git repository



GitHub repository: https://github.com/Hazemtare/FarmServe-Hub



The repository history contains the initial project setup and subsequent implementation, testing, security, and accessibility improvements.
