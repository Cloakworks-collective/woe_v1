// Every test starts with an empty in-memory log table (lib/server/logs.ts).
import { beforeEach } from "vitest";
import { resetMemoryLogs } from "../server/logs";

beforeEach(() => resetMemoryLogs());
