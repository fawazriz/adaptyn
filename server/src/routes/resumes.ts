import { Router } from "express";
import { createResume, deleteResume, getAllResumes, getResumeById, compileResume, updateResume } from "../controllers/resumesController";

const resumesRouter = Router();

// Connect resume URLs to their handlers.
resumesRouter.get("/", getAllResumes);
resumesRouter.get("/:id", getResumeById);
resumesRouter.post("/", createResume);
resumesRouter.put("/:id", updateResume);
resumesRouter.delete("/:id", deleteResume);
// Generate a PDF for the requested resume.
resumesRouter.post("/:id/compile", compileResume);

export default resumesRouter;