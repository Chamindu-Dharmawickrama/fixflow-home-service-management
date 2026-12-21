import { type RequestHandler, Router } from "express";

import type { AppDeps } from "../../deps.js";
import { rateLimitByName } from "../../middleware/rate-limit.js";
import { validate } from "../../middleware/validate.js";
import { authOf, createAuthMiddleware } from "../auth/auth.middleware.js";
import {
  disableTechnicianAccess,
  enableTechnicianAccess,
  grantTechnicianAccess,
  setTechnicianPassword,
} from "./technicians.access.service.js";
import {
  adminTechniciansQuerySchema,
  assignableTechniciansQuerySchema,
  createTechnicianBodySchema,
  grantTechnicianAccessBodySchema,
  setTechnicianPasswordBodySchema,
  technicianIdParamsSchema,
  updateTechnicianBodySchema,
} from "./technicians.schemas.js";
import {
  activateTechnician,
  createTechnician,
  deactivateTechnician,
  getAdminTechnician,
  listAdminTechnicians,
  listAssignableTechnicians,
  listSpecialtyOptions,
  updateTechnician,
} from "./technicians.service.js";

/**
 * `/api/v1/admin/technicians` (FR-060 to FR-062, spec §14): the business's technician resources,
 * who they are, what they have coming up, and who can be given a new job, and their sign-in (D-120):
 *
 * - `POST /:id/access` gives a technician sign-in access (an email and a temporary password);
 * - `POST /:id/access/password` sets a new temporary password and signs them out everywhere;
 * - `POST /:id/access/disable` and `/enable` turn their sign-in off and on.
 *
 * Every endpoint is admin-only (a customer or a technician gets `403`, a visitor `401`). The
 * technician's own side is `technician-area.routes.ts` in the work-orders module.
 */
export function createAdminTechniciansRouter(deps: AppDeps): Router {
  const router = Router();
  const { requireAdmin } = createAuthMiddleware(deps);
  const byAdmin = (req: Parameters<RequestHandler>[0]) => authOf(req).userId;

  router.use(requireAdmin);

  router.get("/", validate({ query: adminTechniciansQuerySchema }), async (req, res) => {
    res.json(await listAdminTechnicians(deps, req.query));
  });

  // Registered before `/:id`, so "assignable" and "specialty-options" are never read as ids.
  router.get(
    "/assignable",
    validate({ query: assignableTechniciansQuerySchema }),
    async (req, res) => {
      res.json(await listAssignableTechnicians(deps, req.query));
    },
  );

  // The specialties a technician may be given: the service categories (D-121).
  router.get("/specialty-options", async (_req, res) => {
    res.json({ data: await listSpecialtyOptions(deps) });
  });

  router.get("/:id", validate({ params: technicianIdParamsSchema }), async (req, res) => {
    res.json({ data: await getAdminTechnician(deps, req.params.id) });
  });

  // The limit runs first, on its own registration: Express cannot type a validated body in a chain
  // that also holds an untyped handler.
  router.post("/", rateLimitByName(deps, "adminWrite", byAdmin));
  router.post("/", validate({ body: createTechnicianBodySchema }), async (req, res) => {
    res.status(201).json({ data: await createTechnician(deps, authOf(req), req.body) });
  });

  router.patch("/:id", rateLimitByName(deps, "adminWrite", byAdmin));
  router.patch(
    "/:id",
    validate({ params: technicianIdParamsSchema, body: updateTechnicianBodySchema }),
    async (req, res) => {
      res.json({ data: await updateTechnician(deps, authOf(req), req.params.id, req.body) });
    },
  );

  router.post("/:id/deactivate", rateLimitByName(deps, "adminWrite", byAdmin));
  router.post(
    "/:id/deactivate",
    validate({ params: technicianIdParamsSchema }),
    async (req, res) => {
      res.json({ data: await deactivateTechnician(deps, authOf(req), req.params.id) });
    },
  );

  router.post("/:id/activate", rateLimitByName(deps, "adminWrite", byAdmin));
  router.post("/:id/activate", validate({ params: technicianIdParamsSchema }), async (req, res) => {
    res.json({ data: await activateTechnician(deps, authOf(req), req.params.id) });
  });

  // Sign-in access (D-120)
  router.post("/:id/access", rateLimitByName(deps, "adminWrite", byAdmin));
  router.post(
    "/:id/access",
    validate({ params: technicianIdParamsSchema, body: grantTechnicianAccessBodySchema }),
    async (req, res) => {
      res
        .status(201)
        .json({ data: await grantTechnicianAccess(deps, authOf(req), req.params.id, req.body) });
    },
  );

  router.post("/:id/access/password", rateLimitByName(deps, "adminWrite", byAdmin));
  router.post(
    "/:id/access/password",
    validate({ params: technicianIdParamsSchema, body: setTechnicianPasswordBodySchema }),
    async (req, res) => {
      res.json({ data: await setTechnicianPassword(deps, authOf(req), req.params.id, req.body) });
    },
  );

  router.post("/:id/access/disable", rateLimitByName(deps, "adminWrite", byAdmin));
  router.post(
    "/:id/access/disable",
    validate({ params: technicianIdParamsSchema }),
    async (req, res) => {
      res.json({ data: await disableTechnicianAccess(deps, authOf(req), req.params.id) });
    },
  );

  router.post("/:id/access/enable", rateLimitByName(deps, "adminWrite", byAdmin));
  router.post(
    "/:id/access/enable",
    validate({ params: technicianIdParamsSchema }),
    async (req, res) => {
      res.json({ data: await enableTechnicianAccess(deps, authOf(req), req.params.id) });
    },
  );

  return router;
}
