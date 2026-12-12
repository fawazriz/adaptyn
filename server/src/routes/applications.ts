import { Router } from "express";
import {
    getAllApplications,
    getApplicationById,
    getApplicationByCategory,
    downloadApplicationResume,
    createApplication,
    updateApplication,
    deleteApplication,
} from "../controllers/applicationsController";
import { parseApplicationUpload } from "../middleware/application-upload";

const applicationRouter = Router();

// Connect application URLs to their handlers.
applicationRouter.get("/", getAllApplications);
applicationRouter.get("/:id", getApplicationById);
applicationRouter.get("/:id/resume", downloadApplicationResume);
applicationRouter.get("/category/:category", getApplicationByCategory);
applicationRouter.post("/", parseApplicationUpload, createApplication);
applicationRouter.put("/:id", updateApplication);
applicationRouter.delete("/:id", deleteApplication);

export default applicationRouter;
