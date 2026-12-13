import { Router } from "express";
import {
  createCareerRecord, deleteCareerRecord, getMyCareerProfile, saveCareerPersonal, saveCareerReference, updateCareerRecord,
} from "../controllers/careerProfilesController";

const careerProfilesRouter = Router();

careerProfilesRouter.get("/", getMyCareerProfile);
careerProfilesRouter.put("/personal", saveCareerPersonal);
careerProfilesRouter.put("/reference-resume", saveCareerReference);
careerProfilesRouter.post("/:section", createCareerRecord);
careerProfilesRouter.put("/:section/:id", updateCareerRecord);
careerProfilesRouter.delete("/:section/:id", deleteCareerRecord);

export default careerProfilesRouter;
