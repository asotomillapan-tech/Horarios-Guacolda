import { createClient, type Client } from "@libsql/client";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createTursoRepository } from "./tursoCore.ts";

let clientInstance: Client | null = null;

export function getTursoMode(): "turso" | "local_libsql" {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  return url && url.length > 0 ? "turso" : "local_libsql";
}

function isGoogleConfigured(): boolean {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return Boolean(id && secret && id !== "MY_GOOGLE_CLIENT_ID");
}

function getClient(): Client {
  if (clientInstance) return clientInstance;
  const remoteUrl = process.env.TURSO_DATABASE_URL?.trim();
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();

  if (remoteUrl) {
    clientInstance = createClient({
      url: remoteUrl,
      authToken: authToken || undefined,
    });
  } else {
    let dataDir = path.resolve(process.cwd(), "data");
    try {
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      fs.accessSync(dataDir, fs.constants.W_OK);
    } catch {
      dataDir = path.join(os.tmpdir(), "guacolda_turso_data");
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
    }
    const dbFile = path.join(dataDir, "guacolda_turso_local.db");
    clientInstance = createClient({
      url: `file:${dbFile}`,
    });
  }
  return clientInstance;
}

const repo = createTursoRepository(getClient, {
  getMode: getTursoMode,
  isGoogleConfigured,
});

export const {
  ensureTursoInitialized,
  upsertUserFromAuth,
  createUserSession,
  getUserBySessionToken,
  revokeSessionToken,
  updateUserProfile,
  listAllUsers,
  getUserById,
  createUserByAdmin,
  updateUserAdmin,
  deleteUserByAdmin,
  getSchoolStateFromDb,
  saveSchoolStateToDb,
  listStudentsFromDb,
  createStudentInDb,
  updateStudentInDb,
  deleteStudentFromDb,
  listGradesFromDb,
  upsertGradeInDb,
  deleteGradeFromDb,
  listAttendanceFromDb,
  upsertAttendanceBatchInDb,
  getDatabaseStatus,
} = repo;
