import { Router } from "express";
import express from "express";
import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import * as c from "../controllers/siteController.js";

// The public website: server-rendered pages anyone can open. No cookies, no login, nothing personal.
const router = Router();

const enquiryLimit = rateLimit({
  windowMs: 60 * 60 * 1000, limit: env.MAIL_RATE_LIMIT_MAX, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).type("text/plain").send("Too many messages from this address. Please try again later."),
});

router.get("/", c.home);
router.get("/about", c.about);
router.get("/admissions", c.admissions);
router.get("/gallery", c.gallery);
router.get("/media/:id/:variant", c.media);
router.get("/news", c.newsIndex);
router.get("/news/:slug", c.post);
router.get("/contact", c.contactPage);
router.post("/contact", enquiryLimit, express.urlencoded({ extended: false, limit: "20kb" }), c.sendEnquiry);
router.get("/sitemap.xml", c.sitemap);
router.get("/robots.txt", c.robots);

export default router;
