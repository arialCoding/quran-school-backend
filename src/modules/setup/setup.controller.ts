import { asyncHandler } from "../../shared/utils/asyncHandler";
import { sendSuccess } from "../../shared/utils/response";
import { getAuth } from "../../middleware/authenticate";
import type { InitialSetupInput, SchoolUpdateInput } from "./setup.schemas";
import type { SetupService } from "./setup.service";

export function createSetupController(service: SetupService) {
  return {
    status: asyncHandler(async (_req, res) => {
      sendSuccess(res, service.status());
    }),

    initialize: asyncHandler(async (req, res) => {
      const result = await service.initialize(req.body as InitialSetupInput);
      sendSuccess(res, result, { status: 201, message: "Setup completed successfully" });
    }),

    getSchool: asyncHandler(async (_req, res) => {
      sendSuccess(res, service.getSchool());
    }),

    updateSchool: asyncHandler(async (req, res) => {
      sendSuccess(
        res,
        service.updateSchool(getAuth(req).userId, req.body as SchoolUpdateInput),
        { message: "School information updated successfully" },
      );
    }),
  };
}
