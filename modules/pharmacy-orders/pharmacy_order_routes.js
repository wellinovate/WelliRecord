import express from "express";
import { protect } from "../auth/auth_middleware.js";
import { restrictClinicalScope } from "../auth/clinical_scope_middleware.js";
import { requireOrgVerified } from "../organizations/require_org_verified_middleware.js";
import { requirePermission } from "../team/require_permission_middleware.js";
import { validate } from "../../shared/middlewares/validator.js";
import { requireWriteConsent } from "../access/require_write_consent_middleware.js";
import {
  createPharmacyOrderController,
  getAllPharmacyOrdersController,
  updatePharmacyOrderStatusController,
  dispensePharmacyOrderController,
} from "./pharmacy_order_controller.js";
import {
  createPharmacyOrderSchema,
  updatePharmacyOrderStatusSchema,
  dispensePharmacyOrderSchema,
} from "./pharmacy_order_validation.js";

const router = express.Router();

router.get(
  "/",
  protect,
  requireOrgVerified,
  restrictClinicalScope("pharmacy-orders"),
  requirePermission("view_prescriptions"),
  getAllPharmacyOrdersController,
);

router.post(
  "/",
  protect,
  requireOrgVerified,
  restrictClinicalScope("pharmacy-orders"),
  requirePermission("create_prescriptions"),
  validate(createPharmacyOrderSchema),
  requireWriteConsent("medications"),
  createPharmacyOrderController,
);

router.patch(
  "/:id/status",
  protect,
  requireOrgVerified,
  restrictClinicalScope("pharmacy-orders"),
  requirePermission("view_prescriptions"),
  validate(updatePharmacyOrderStatusSchema),
  updatePharmacyOrderStatusController,
);

router.patch(
  "/:id/dispense",
  protect,
  requireOrgVerified,
  restrictClinicalScope("pharmacy-orders"),
  requirePermission("dispense_medications"),
  validate(dispensePharmacyOrderSchema),
  dispensePharmacyOrderController,
);

export default router;
