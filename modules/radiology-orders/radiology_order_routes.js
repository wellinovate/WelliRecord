import express from "express";
import { protect } from "../auth/auth_middleware.js";
import { restrictClinicalScope } from "../auth/clinical_scope_middleware.js";
import { requireOrgVerified } from "../organizations/require_org_verified_middleware.js";
import { requirePermission } from "../team/require_permission_middleware.js";
import { requireWriteConsent } from "../access/require_write_consent_middleware.js";
import { validate } from "../../shared/middlewares/validator.js";
import {
  createRadiologyOrderController,
  getAllRadiologyOrdersController,
  updateRadiologyOrderStatusController,
  uploadRadiologyImageController,
  publishRadiologyReportController,
  reviewRadiologyReportController,
  setRadiologyNoteController,
  releaseRadiologyReportController,
} from "./radiology_order_controller.js";
import { createUpload, RADIOLOGY_MIME_TYPES } from "../../shared/middlewares/upload.js";
import {
  createRadiologyOrderSchema,
  updateRadiologyOrderStatusSchema,
  publishRadiologyReportSchema,
} from "./radiology_order_validation.js";

const router = express.Router();
// 50MB covers a single DICOM slice/image comfortably; revisit if real
// multi-frame studies coming through this route need more.
const upload = createUpload({ maxSizeMB: 50, allowedMimeTypes: RADIOLOGY_MIME_TYPES, maxFiles: 1 });

router.get(
  "/",
  protect,
  requireOrgVerified,
  restrictClinicalScope("radiology"),
  requirePermission("view_radiology_orders"),
  getAllRadiologyOrdersController,
);

router.post(
  "/",
  protect,
  requireOrgVerified,
  restrictClinicalScope("radiology"),
  requirePermission("create_radiology_orders"),
  validate(createRadiologyOrderSchema),
  requireWriteConsent("radiology"),
  createRadiologyOrderController,
);

router.patch(
  "/:id/status",
  protect,
  requireOrgVerified,
  restrictClinicalScope("radiology"),
  requirePermission("view_radiology_orders"),
  validate(updateRadiologyOrderStatusSchema),
  updateRadiologyOrderStatusController,
);

router.post(
  "/:id/images",
  protect,
  requireOrgVerified,
  restrictClinicalScope("radiology"),
  requirePermission("write_radiology_reports"),
  upload.single("file"),
  uploadRadiologyImageController,
);

router.patch(
  "/:id/report",
  protect,
  requireOrgVerified,
  restrictClinicalScope("radiology"),
  requirePermission("write_radiology_reports"),
  validate(publishRadiologyReportSchema),
  publishRadiologyReportController,
);

router.post(
  "/:id/review",
  protect,
  requireOrgVerified,
  restrictClinicalScope("radiology"),
  requirePermission("approve_radiology_reports"),
  reviewRadiologyReportController,
);

router.put(
  "/:id/patient-note",
  protect,
  requireOrgVerified,
  restrictClinicalScope("radiology"),
  requirePermission("write_radiology_reports"),
  setRadiologyNoteController,
);

router.post(
  "/:id/release",
  protect,
  requireOrgVerified,
  restrictClinicalScope("radiology"),
  requirePermission("write_radiology_reports"),
  releaseRadiologyReportController,
);

export default router;
