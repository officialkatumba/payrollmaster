# KATUMBAPAY V2

Classic Node.js, Express, EJS, MongoDB MVC payroll processing app with Mongo-backed admin sessions, sponsor ad-lock monetization, server-side paginated results, and A5 DOCX payslips.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure `.env`:
   ```bash
   PORT=3000
   MONGO_URI=mongodb://127.0.0.1:27017/masterpayroll
   SESSION_SECRET=replace-with-a-long-random-secret
   ADMIN_USERNAME=admin
   ADMIN_PASSWORD_HASH=<bcrypt-hash>
   ```

3. Start MongoDB, then run:
   ```bash
   npm start
   ```

The development `.env` included in this workspace uses `admin` / `admin123`.

## Payroll Upload Columns

Upload `.xlsx` or `.csv` files with these exact headers:

```text
employeeName, nrcNumber, baseSalary, allowance1Label, allowance1, deduction1Label, deduction1
```

Processed payroll runs are saved in MongoDB and individual payslips are downloaded as `.docx` files.
