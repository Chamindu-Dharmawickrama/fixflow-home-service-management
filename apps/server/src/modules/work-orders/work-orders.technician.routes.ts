import { type RequestHandler, Router } from "express";

import type { AppDeps } from "../../deps.js";
import { rateLimitByName } from "../../middleware/rate-limit.js";
import { validate } from "../../middleware/validate.js";
import { authOf, createAuthMiddleware } from "../auth/auth.middleware.js";
import {
  createWorkOrderUpdateBodySchema,
  technicianJobsQuerySchema,
  technicianTransitionBodySchema,
  workOrderIdParamsSchema,
} from "./work-orders.schemas.js";
import {
  addWorkOrderUpdate,
  getTechnicianJob,
  getTechnicianProfile,
  listTechnicianJobs,
  transitionTechnicianJob,
} from "./work-orders.technician.service.js";

/**
 * `/api/v1/technician/*` (T28, FR-063, D-120): the signed-in technician's own side.
 *
 * - `GET /profile` — their record, their sign-in email and their job counts;
 * - `GET /jobs?view=assigned|completed` — the jobs assigned to them, or the ones they completed;
 * - `GET /jobs/:id` — one of their jobs in full (anyone else's is `404`);
 * - `POST /jobs/:id/transitions` — start (`START`) or complete (`COMPLETE`) it;
 * - `POST /jobs/:id/updates` — a progress update or an issue report (`201`).
 *
 * Every endpoint needs a technician session (an admin or a customer gets `403`, a visitor `401`),
 * and every query is scoped to the technician the session belongs to.
 */
export function createTechnicianAreaRouter(deps: AppDeps): Router {
  const router = Router();
  const { requireTechnician } = createAuthMiddleware(deps);
  const byTechnician = (req: Parameters<RequestHandler>[0]) => authOf(req).userId;

  router.use(requireTechnician);

  router.get("/profile", async (req, res) => {
    res.json({ data: await getTechnicianProfile(deps, authOf(req)) });
  });

  router.get("/jobs", validate({ query: technicianJobsQuerySchema }), async (req, res) => {
    res.json(await listTechnicianJobs(deps, authOf(req), req.query));
  });

  router.get("/jobs/:id", validate({ params: workOrderIdParamsSchema }), async (req, res) => {
    res.json({ data: await getTechnicianJob(deps, authOf(req), req.params.id) });
  });

  // The limit runs first, on its own registration: Express cannot type a validated body in a chain
  // that also holds an untyped handler.
  router.post("/jobs/:id/transitions", rateLimitByName(deps, "technicianWrite", byTechnician));
  router.post(
    "/jobs/:id/transitions",
    validate({ params: workOrderIdParamsSchema, body: technicianTransitionBodySchema }),
    async (req, res) => {
      const { job, startedBeforeSchedule } = await transitionTechnicianJob(
        deps,
        authOf(req),
        req.params.id,
        req.body,
      );
      res.json({ data: job, meta: { startedBeforeSchedule } });
    },
  );

  router.post("/jobs/:id/updates", rateLimitByName(deps, "technicianWrite", byTechnician));
  router.post(
    "/jobs/:id/updates",
    validate({ params: workOrderIdParamsSchema, body: createWorkOrderUpdateBodySchema }),
    async (req, res) => {
      res
        .status(201)
        .json({ data: await addWorkOrderUpdate(deps, authOf(req), req.params.id, req.body) });
    },
  );

  return router;
}
