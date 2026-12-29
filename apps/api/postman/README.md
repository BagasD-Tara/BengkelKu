# Postman Testing Template — BengkelKu API

Folder ini berisi template testing siap pakai untuk **Postman** yang mencakup seluruh **26 endpoint** pada **9 modul** BengkelKu API, ditambah skenario pengujian **Idempotency**, **RBAC (Owner vs Kasir)**, dan **Negative/Error Cases**.

## File yang Tersedia

1. `BengkelKu_API.postman_collection.json` — Collection lengkap (10 folder, 37 request) beserta Pre-request Script & Test Script otomatis.
2. `BengkelKu_Local.postman_environment.json` — Environment lokal (`baseUrl = http://localhost:3000/api`) dan kredensial Owner default hasil seed.

## Cara Import ke Postman

1. Buka aplikasi **Postman**.
2. Klik tombol **Import** di kiri atas.
3. Pilih kedua file berikut sekaligus (atau drag & drop):
   - `apps/api/postman/BengkelKu_API.postman_collection.json`
   - `apps/api/postman/BengkelKu_Local.postman_environment.json`
4. Di pojok kanan atas Postman, pilih environment **BengkelKu Local**.

## Persiapan Sebelum Testing

Pastikan backend API berjalan dan database sudah di-seed:

```bash
cd apps/api
npx prisma db seed
cd ../..
npm run dev --workspace=@bengkelku/api
```

Akun Owner default hasil seed:
- **Email**: `owner@bengkelku.id`
- **Password**: `Password123!`

## Cara Menjalankan Test

### Opsi A — Jalankan Otomatis Semua Endpoint (Collection Runner)
1. Klik kanan pada collection **BengkelKu API** → pilih **Run collection**.
2. Pastikan semua folder tercentang sesuai urutan (`01. Health` s/d `10. Negative & RBAC Tests`).
3. Klik **Run BengkelKu API**.

Seluruh variabel (`accessToken`, `kasirToken`, `userId`, `categoryId`, `productId`, `transactionId`, `idempotencyKey`, dll.) akan terisi otomatis antar-request.

### Opsi B — Testing Manual per Endpoint
1. Jalankan dulu **`02. Auth` → `Login (Owner)`** agar `{{accessToken}}` otomatis tersimpan.
2. Setelah itu, semua endpoint terproteksi sudah otomatis memakai Bearer Token tersebut.
3. Untuk endpoint yang membutuhkan ID (`:id` atau `productId`/`categoryId`), jalankan dulu endpoint `Create ...` di modul terkait atau isi manual di environment **BengkelKu Local**.
4. Query parameter opsional (seperti `search`, `startDate`, `endDate`, `status`, dll.) sudah disiapkan dalam posisi **nonaktif** di tab **Params** — cukup centang jika ingin mengetes filter tertentu.

## Cakupan Endpoint

| Folder | Endpoint |
| :--- | :--- |
| **01. Health** | `GET /api/health` |
| **02. Auth** | `POST /api/auth/login`, `GET /api/auth/me` |
| **03. Users (Owner)** | `POST /api/users`, `GET /api/users`, `PATCH /api/users/:id`, `POST /api/auth/login` (Kasir) |
| **04. Categories** | `POST /api/categories`, `GET /api/categories`, `PATCH /api/categories/:id`, `DELETE /api/categories/:id` |
| **05. Products** | `POST /api/products`, `GET /api/products`, `GET /api/products/low-stock`, `GET /api/products/:id` (Owner & Kasir), `PATCH /api/products/:id` |
| **06. Stock** | `POST /api/stock-in`, `GET /api/stock-movements`, `POST /api/stock-adjustments` |
| **07. Transactions** | `POST /api/transactions` (+ Replay Idempotency Test), `GET /api/transactions`, `GET /api/transactions/:id`, `POST /api/transactions/:id/cancel` |
| **08. Dashboard** | `GET /api/dashboard` |
| **09. Reports (Owner)** | `GET /api/reports/sales`, `GET /api/reports/top-products`, `GET /api/reports/stock` |
| **10. Negative & RBAC Tests** | 401 Unauthorized, 401 Invalid Credentials, 403 Forbidden (Kasir), 400 Missing Idempotency-Key, 409 Double Cancel, 409 Category In Use |

