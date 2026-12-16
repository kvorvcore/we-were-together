// 만든 지 3시간이 지난 방과 그 방의 줄·사진을 Firebase에서 지웁니다.
// GitHub Actions가 30분마다 실행하며, FIREBASE_SERVICE_ACCOUNT 시크릿이 필요합니다.
import { createSign } from "node:crypto";

const DB = "https://we-were-together-default-rtdb.asia-southeast1.firebasedatabase.app";
const TTL = 3 * 60 * 60 * 1000;
const b64 = (x) => Buffer.from(x).toString("base64url");

async function token(sa) {
  const t = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email",
    aud: "https://oauth2.googleapis.com/token", iat: t, exp: t + 3600,
  }));
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(sa.private_key).toString("base64url");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${body}.${sig}` }),
  });
  if (!r.ok) throw new Error("토큰 발급 실패: " + (await r.text()));
  return (await r.json()).access_token;
}

const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) { console.log("FIREBASE_SERVICE_ACCOUNT 시크릿이 없어 건너뜁니다."); process.exit(0); }
const auth = { Authorization: "Bearer " + (await token(JSON.parse(raw))) };
const cutoff = Date.now() - TTL;
const q = await fetch(`${DB}/rooms.json?orderBy=%22created%22&endAt=${cutoff}`, { headers: auth });
if (!q.ok) throw new Error("방 목록 조회 실패: " + (await q.text()));
const codes = Object.keys((await q.json()) || {});
if (!codes.length) { console.log("지울 방이 없습니다."); process.exit(0); }
const del = {};
for (const c of codes) { del[`rows/${c}`] = null; del[`rooms/${c}`] = null; }
const r = await fetch(`${DB}/.json`, { method: "PATCH", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(del) });
if (!r.ok) throw new Error("삭제 실패: " + (await r.text()));
console.log(`${codes.length}개 방을 지웠습니다.`);
