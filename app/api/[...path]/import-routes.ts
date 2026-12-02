import { createHash } from "node:crypto";
import { applyPlanning } from "../../../src/server/assisted.ts";
import { z } from "zod";
import { asUser } from "../../../src/server/db.ts";
import {
  accountFor,
  extractPreview,
  stagePreview,
  UserError,
} from "../../../src/server/imports.ts";
import { json, limitedBody } from "../../../src/server/http.ts";
import type { Handler } from "./shared.ts";

export const importRoutes: Record<string, Handler> = {
  "POST planning/import": async (db, user, request) => {
    const form = await limitedBody(request, 10 * 1024 * 1024 + 100000).then(
      (bytes) =>
        new Response(new Uint8Array(bytes), {
          headers: { "Content-Type": request.headers.get("content-type")! },
        }).formData(),
    );
    const file = form.get("file");
    if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".xlsx"))
      throw new UserError("Selecione sua planilha XLSX.");
    const preview = await extractPreview(file, "BRL");
    const planning = (preview.reference as { planning?: unknown })?.planning;
    return json(
      await applyPlanning(
        db,
        user,
        planning,
        createHash("sha256")
          .update(Buffer.from(await file.arrayBuffer()))
          .digest("hex"),
        file.name,
      ),
    );
  },
  "POST imports/preview": async (db, user, request) => {
    const bytes = await limitedBody(request, 11 * 1024 * 1024);
    const form = await new Response(bytes as BodyInit, {
      headers: { "content-type": request.headers.get("content-type") || "" },
    }).formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new UserError("Selecione um arquivo.");
    const accountId = z.uuid().parse(form.get("account_id"));
    const account = await asUser(db, user.userId, (tx) =>
      accountFor(tx, user.familyId, accountId),
    );
    const preview = await extractPreview(file, account.currency);
    return json(
      await stagePreview(
        db,
        user,
        accountId,
        { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) },
        preview,
      ),
    );
  },
};
