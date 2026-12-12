import { Router } from "express";
import {
    getAllApplications,
    getApplicationById,
    getApplicationByCategory,
    getApplicationResume,
    createApplication,
    updateApplication,
    deleteApplication,
} from "../controllers/applicationsController";
import { changeApplicationResume } from "../controllers/applicationResumeController";
import { parseApplicationUpload, parseAttachmentUpload } from "../middleware/application-upload";

const applicationRouter = Router();

// Connect application URLs to their handlers.
applicationRouter.get("/", getAllApplications);
applicationRouter.get("/:id", getApplicationById);
applicationRouter.get("/:id/resume", getApplicationResume);
applicationRouter.get("/category/:category", getApplicationByCategory);
applicationRouter.post("/", parseApplicationUpload, createApplication);
applicationRouter.patch("/:id/resume", parseAttachmentUpload, changeApplicationResume);
applicationRouter.delete("/:id/resume", changeApplicationResume);
applicationRouter.put("/:id", updateApplication);
applicationRouter.delete("/:id", deleteApplication);

export default applicationRouter;
