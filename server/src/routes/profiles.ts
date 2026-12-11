import { Router } from "express";
import { getMyProfile, updateMyProfile, deleteMyProfile } from "../controllers/profilesController";

const profilesRouter = Router();

// Connect profile URLs to their handlers.
profilesRouter.get("/", getMyProfile);
profilesRouter.put("/", updateMyProfile);
profilesRouter.delete("/", deleteMyProfile);

export default profilesRouter;