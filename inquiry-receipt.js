import { SERVICES } from "./inquiry-services.js";

const request = new URLSearchParams(location.search).get("request");
const receipt = document.getElementById("inquiry-receipt");
if (request === "support") {
  receipt.textContent = "We’ve received your website inquiry. We’ll follow up by email. No services have been ordered or renewed.";
} else if (request === "concept") {
  receipt.textContent = "We’ve received your free homepage concept request. We’ll review your book and email you to confirm whether the project is a fit.";
} else if (request === "guidance") {
  receipt.textContent = "We’ve received your message. We’ll email you with our suggestions for getting started.";
} else if (Object.hasOwn(SERVICES, request) && request !== "care") {
  receipt.textContent = "We’ve received your quote request for " + SERVICES[request] + ". We’ll follow up by email to discuss scope and pricing.";
}
