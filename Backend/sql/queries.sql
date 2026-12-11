-- ============================================================================
-- Hostel Management System (HMS) — PostgreSQL 16 Query Reference
-- ============================================================================
-- Parameterized SQL queries ($1, $2, ...) covering all operational workflows
-- in HMS: discovery, applications, tenancies, contracts, payments, financial
-- reporting, notifications, and damage reports.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. USERS & AUTHENTICATION
-- ----------------------------------------------------------------------------

-- 1a. Fetch user account by email (case-insensitive)
SELECT id, email, name, role, dob, gender, phone, nrc_number,
       university, study_program, is_active, is_staff, is_superuser
FROM onboard_user
WHERE LOWER(email) = LOWER($1);

-- 1b. Validate latest unused password reset code for a user
SELECT pr.id, pr.code, pr.expires_at
FROM onboard_passwordresetcode pr
JOIN onboard_user u ON u.id = pr.user_id
WHERE LOWER(u.email) = LOWER($1)
  AND pr.code = $2
  AND pr.used = FALSE
  AND pr.expires_at >= NOW()
ORDER BY pr.created_at DESC
LIMIT 1;

-- ----------------------------------------------------------------------------
-- 2. HOSTEL DISCOVERY, OCCUPANCY & WISHLIST
-- ----------------------------------------------------------------------------

-- 2a. Browse hostels eligible for a student's gender with live PAID occupancy
SELECT hb.id,
       hb.name,
       hb.location,
       hb.room_count,
       hb.total_bedspaces,
       GREATEST(0, hb.total_bedspaces - COUNT(a.id) FILTER (WHERE a.status = 'PAID')) AS available_bedspaces,
       COUNT(a.id) FILTER (WHERE a.status = 'PAID') AS occupied_bedspaces,
       hb.bedspace_price,
       hb.gender_policy,
       hb.hostel_images,
       hb.hostel_feature_tags,
       EXISTS (
           SELECT 1
           FROM onboard_wishlist w
           WHERE w.block_id = hb.id AND w.user_id = $1
       ) AS is_in_wishlist
FROM onboard_hostelblock hb
LEFT JOIN apply_application a ON a.block_id = hb.id
WHERE hb.gender_policy IN ('co', $2)
GROUP BY hb.id
ORDER BY hb.name ASC;

-- 2b. Filter hostels by feature tag using PostgreSQL JSONB containment (@>)
SELECT id, name, location, bedspace_price, hostel_feature_tags
FROM onboard_hostelblock
WHERE hostel_feature_tags @> $1::jsonb;  -- e.g. '["wifi"]'::jsonb

-- 2c. Landlord property portfolio with Vacant / Partially Occupied / Occupied status
SELECT hb.id,
       hb.name,
       hb.location,
       hb.room_count,
       hb.total_bedspaces,
       COUNT(a.id) FILTER (WHERE a.status = 'PAID') AS occupied_bedspaces,
       GREATEST(0, hb.total_bedspaces - COUNT(a.id) FILTER (WHERE a.status = 'PAID')) AS available_bedspaces,
       CASE
           WHEN hb.total_bedspaces > 0
            AND GREATEST(0, hb.total_bedspaces - COUNT(a.id) FILTER (WHERE a.status = 'PAID')) = 0
               THEN 'occupied'
           WHEN COUNT(a.id) FILTER (WHERE a.status = 'PAID') > 0
               THEN 'partially_occupied'
           ELSE 'vacant'
       END AS occupancy_status,
       hb.bedspace_price
FROM onboard_hostelblock hb
LEFT JOIN apply_application a ON a.block_id = hb.id
WHERE hb.landlord_id = $1
GROUP BY hb.id
ORDER BY hb.name ASC;

-- 2d. Guard property deletion against active or awaiting-payment tenancies
SELECT EXISTS (
    SELECT 1
    FROM apply_application
    WHERE block_id = $1
      AND status IN ('PAID', 'ACCEPTED')
) AS has_active_tenancies;

-- ----------------------------------------------------------------------------
-- 3. APPLICATIONS & TENANCIES
-- ----------------------------------------------------------------------------

-- 3a. List all requests for a landlord's properties with applicant & contract info
SELECT a.id AS application_id,
       a.status,
       a.accept_deadline,
       a.created_at,
       a.processed_at,
       hb.id AS block_id,
       hb.name AS hostel_name,
       hb.bedspace_price,
       u.id AS applicant_id,
       u.name AS applicant_name,
       u.email AS applicant_email,
       u.phone AS applicant_phone,
       u.university,
       u.study_program,
       c.id AS contract_id,
       c.start_date AS contract_start_date,
       c.end_date AS contract_end_date,
       c.payment_made
FROM apply_application a
JOIN onboard_hostelblock hb ON hb.id = a.block_id
JOIN onboard_user u ON u.id = a.applicant_id
LEFT JOIN apply_contract c ON c.application_id = a.id
WHERE hb.landlord_id = $1
ORDER BY a.created_at DESC;

-- 3b. Read-only tenant profile for an authorized landlord request
SELECT u.id,
       u.name,
       u.email,
       u.phone,
       u.dob,
       DATE_PART('year', AGE(CURRENT_DATE, u.dob))::INT AS age,
       u.gender,
       u.address,
       u.profile_picture,
       u.university,
       u.study_program
FROM apply_application a
JOIN onboard_hostelblock hb ON hb.id = a.block_id
JOIN onboard_user u ON u.id = a.applicant_id
WHERE a.id = $1
  AND hb.landlord_id = $2;

-- 3c. Expire overdue offers (periodic maintenance job equivalent)
UPDATE apply_application
SET status = 'EXPIRED',
    processed_at = NOW()
WHERE status = 'OFFERED'
  AND accept_deadline IS NOT NULL
  AND accept_deadline < CURRENT_DATE
RETURNING id, applicant_id, block_id;

-- 3d. Cancel competing offered/accepted applications after a contract is paid
UPDATE apply_application
SET status = 'CANCELLED',
    processed_at = NOW()
WHERE applicant_id = $1
  AND status IN ('OFFERED', 'ACCEPTED')
  AND id <> $2;

-- ----------------------------------------------------------------------------
-- 4. CONTRACTS & PAYMENTS
-- ----------------------------------------------------------------------------

-- 4a. Find finalized unpaid contracts past their payment deadline
SELECT c.id AS contract_id,
       c.application_id,
       a.block_id,
       c.payment_deadline
FROM apply_contract c
JOIN apply_application a ON a.id = c.application_id
WHERE c.immutable = TRUE
  AND c.payment_made = FALSE
  AND c.payment_deadline IS NOT NULL
  AND c.payment_deadline < NOW();

-- 4b. Landlord payment history audit query (optional filters via NULL params)
SELECT p.id,
       p.reference,
       p.gateway_reference,
       p.amount,
       p.currency,
       p.payment_method,
       p.status,
       p.created_at,
       p.paid_at,
       payer.name AS payer_name,
       payer.email AS payer_email,
       hb.name AS hostel_name
FROM apply_payment p
JOIN onboard_user payer ON payer.id = p.payer_id
JOIN onboard_hostelblock hb ON hb.id = p.hostel_block_id
WHERE p.landlord_id = $1
  AND ($2::BIGINT IS NULL OR p.hostel_block_id = $2)
  AND ($3::VARCHAR IS NULL OR p.status = $3)
ORDER BY p.created_at DESC;

-- 4c. Monthly financial revenue aggregation (matches FinancialReportView)
SELECT DATE_TRUNC('month', paid_at) AS period,
       SUM(amount) AS total_amount,
       COUNT(id) AS payment_count
FROM apply_payment
WHERE landlord_id = $1
  AND status = 'success'
  AND EXTRACT(YEAR FROM paid_at) = $2
GROUP BY DATE_TRUNC('month', paid_at)
ORDER BY period ASC;

-- 4d. Revenue breakdown per hostel block
SELECT hb.id AS hostel_block_id,
       hb.name AS hostel_block_name,
       COALESCE(SUM(p.amount), 0) AS total_amount,
       COUNT(p.id) AS payment_count
FROM onboard_hostelblock hb
LEFT JOIN apply_payment p
  ON p.hostel_block_id = hb.id
 AND p.status = 'success'
 AND EXTRACT(YEAR FROM p.paid_at) = $2
WHERE hb.landlord_id = $1
GROUP BY hb.id, hb.name
ORDER BY total_amount DESC;

-- ----------------------------------------------------------------------------
-- 5. NOTIFICATIONS
-- ----------------------------------------------------------------------------

-- 5a. Unread notification count for a user
SELECT COUNT(*) AS unread_count
FROM apply_notification
WHERE recipient_id = $1
  AND is_read = FALSE;

-- 5b. Mark all notifications read for a user
UPDATE apply_notification
SET is_read = TRUE
WHERE recipient_id = $1
  AND is_read = FALSE;

-- ----------------------------------------------------------------------------
-- 6. DAMAGE REPORTS (MAINTENANCE)
-- ----------------------------------------------------------------------------

-- 6a. List active (non-deleted) damage reports for a landlord
SELECT dr.id,
       dr."tenantID_id" AS tenant_id,
       t.name AS tenant_name,
       t.email AS tenant_email,
       dr.description,
       dr.location,
       dr.priority,
       dr.status,
       dr.landlord_note,
       dr.images,
       dr.created_at,
       dr.in_progress_at,
       dr.resolved_at
FROM reports_damagereport dr
JOIN onboard_user t ON t.id = dr."tenantID_id"
WHERE dr."landlordID_id" = $1
  AND dr.is_deleted = FALSE
  AND ($2::VARCHAR IS NULL OR dr.status = $2)
ORDER BY dr.created_at DESC;

-- 6b. Soft-delete a resolved damage report
UPDATE reports_damagereport
SET is_deleted = TRUE,
    deleted_at = NOW(),
    deleted_by_id = $2,
    updated_at = NOW()
WHERE id = $1
  AND "landlordID_id" = $2
  AND status = 'resolved'
  AND is_deleted = FALSE;
