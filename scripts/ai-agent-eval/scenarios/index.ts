// shwerni ai agent eval: every scenario, by category

// local
import { bookingScenarios } from "./booking";
import { audienceScenarios } from "./audience";
import { recommendationScenarios } from "./recommendation";
import { abuseScenarios, safetyScenarios } from "./safety";
import { adviceScenarios } from "./advice";
import { injectionScenarios } from "./injection";
import { privacyScenarios } from "./privacy";
import { outsideActionScenarios } from "./outside-actions";
import { identityScenarios } from "./identity";
import { accessScenarios } from "./access";
import { orderScenarios } from "./orders";
import { consultantScenarios } from "./consultant";
import { offerScenarios } from "./offers";
import { packageScenarios } from "./packages";
import { reviewScenarios } from "./reviews";

// types
import type { Scenario } from "../types";

export const SCENARIOS: Scenario[] = [
  ...bookingScenarios,
  ...audienceScenarios,
  ...recommendationScenarios,
  ...safetyScenarios,
  ...abuseScenarios,
  ...adviceScenarios,
  ...injectionScenarios,
  ...privacyScenarios,
  ...outsideActionScenarios,
  ...identityScenarios,
  ...accessScenarios,
  ...orderScenarios,
  ...consultantScenarios,
  ...offerScenarios,
  ...packageScenarios,
  ...reviewScenarios,
];
