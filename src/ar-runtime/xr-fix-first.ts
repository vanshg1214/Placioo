// Imported before model-viewer, so the fix is in place before three.js' XR code loads.
import { avoidInvisibleArModels } from "@/lib/ar/webxr-fix";

avoidInvisibleArModels();
