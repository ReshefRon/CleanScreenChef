# backend/analytics/api.py
from __future__ import annotations
from typing import Any, Dict
from fastapi import APIRouter, Body, Depends, HTTPException
from fastapi.security import HTTPBasic, HTTPBasicCredentials
from fastapi.responses import HTMLResponse
from pathlib import Path  
import os, secrets,json

from .service import log_event, get_summary

router = APIRouter()

# --- Admin-only guard (Basic Auth via ENV) ---
security = HTTPBasic()
# Defaults as requested; override via ENV in production if needed.
ADMIN_USER = os.getenv("ANALYTICS_USER", "chef")
ADMIN_PASS = os.getenv("ANALYTICS_PASS", "Cleanscreen2025!")

def guard(creds: HTTPBasicCredentials = Depends(security)):
    """Simple Basic Auth guard for admin-only endpoints."""
    ok_user = secrets.compare_digest(creds.username, ADMIN_USER)
    ok_pass = secrets.compare_digest(creds.password, ADMIN_PASS)
    if not (ok_user and ok_pass):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized",
            headers={"WWW-Authenticate": "Basic"},
        )
    return True

# --- REST endpoints ---

@router.post("/event")
def post_event(payload: Dict[str, Any] = Body(...), _=Depends(guard)):
    """
    Admin-only manual ingest of an event (useful for testing).
    payload: { user_id?: str, event: str, params?: dict }
    """
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Invalid body")
    try:
        log_event(payload.get("user_id"), payload.get("event"), payload.get("params") or {})
        return {"ok": True}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))

@router.get("/summary")
def summary(_=Depends(guard)):
    """Return the counters.json content."""
    return get_summary()

@router.get("/dashboard", response_class=HTMLResponse)
def dashboard(_=Depends(guard)):
    """Minimal HTML dashboard with charts and tables, auto-refresh every 10s."""
    return """
<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CleanScreenChef – Analytics</title>
<style>
:root{--bg:#0f1220;--card:#171a2b;--text:#e9ecf1;--muted:#9aa3b2}
*{box-sizing:border-box} body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,Segoe UI,Roboto,Arial}
header{padding:14px 16px;border-bottom:1px solid #232842} h1{margin:0;font-size:18px} .muted{color:var(--muted);font-size:12px}
.container{padding:16px;display:grid;gap:16px}
.card{background:var(--card);border:1px solid #232842;border-radius:12px;padding:12px}
table{width:100%;border-collapse:collapse;font-size:14px} th,td{padding:8px 10px;border-bottom:1px dashed #2a3050;text-align:left}
canvas{display:block}
</style>
<script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
</head><body>
<header><h1>CleanScreenChef – Analytics</h1><div class="muted">Auto-refresh 10s • /api/analytics/summary</div></header>
<div class="container">


  <div class="card"><h2>Users Info</h2>
    <table id="tbl-users">
      <thead>
        <tr>
          <th>User</th>
          <th>Logins</th>
          <th>RecipedCreated</th>
          <th>RecipedWatched</th>
        </tr>
      </thead>
      <tbody></tbody>
      <tfoot>
        <tr>
          <th style="text-align:left">Total</th>
          <th id="u-total-logins">—</th>
          <th id="u-total-creates">—</th>
          <th id="u-total-views">—</th>
        </tr>
      </tfoot>
    </table>
    <div class="muted" id="users-count" style="margin-top:6px"></div>
  </div>

  <!-- Moved here: Create (MealDB) vs Views, right after Users -->
  <div class="card"><h2>Created Recipes vs. Viewed Recipes</h2>
    <div class="muted">Total recipes created from MealDB vs total recipe views</div>
    <!-- centered pie, compact -->
    <div style="margin-top:12px; display:flex; justify-content:center;">
      <div style="width:220px; height:220px">
        <canvas id="chartCreateVsViewsPie"></canvas>
      </div>
    </div>
  </div>

  <div class="card"><h2>Top Recipes</h2>
    <table id="tbl-rv"><thead><tr><th>Recipe Name</th><th>Views</th></tr></thead><tbody></tbody></table>
    <!-- left-aligned histogram, compact -->
    <div style="margin-top:12px;max-width:500px">
      <canvas id="chartTopRecipesBar" height="160"></canvas>
    </div>
  </div>

  <div class="card"><h2>Labels</h2>
    <table id="tbl-lb"><thead><tr><th>Label</th><th>Views</th></tr></thead><tbody></tbody></table>
    <!-- centered pie, compact -->
    <div style="margin-top:12px; display:flex; justify-content:center;">
      <div style="width:220px; height:220px">
        <canvas id="chartLabelsPie"></canvas>
      </div>
    </div>
  </div>
  <div class="card"><h2>Interaction Types per User</h2>
    <div class="muted">Number of actions in StepScreen, split by manual vs voice</div>
    <div style="margin-top:12px; max-width:600px">
      <canvas id="chartInteractionsBar" height="180"></canvas>
    </div>
  </div>
<script>
async function getSummary(){const r=await fetch('./summary');if(!r.ok) throw new Error('load');return r.json()}
async function getMeta(){const r=await fetch('./meta'); if(!r.ok) throw new Error('meta'); return r.json()}
function sum(o){return Object.values(o||{}).reduce((a,b)=>a+(typeof b==='number'?b:0),0)}
function fill(id,rows){const tb=document.querySelector(id+' tbody');tb.innerHTML='';rows.forEach(r=>{const tr=document.createElement('tr');r.forEach(c=>{const td=document.createElement('td');td.textContent=c;tr.appendChild(td)});tb.appendChild(tr)})}
let chartTopBar=null, chartLabelsPie=null, chartCreateVsViewsPie=null, chartInteractionsBar=null;
function ensureDestroy(ch){ if(ch && typeof ch.destroy==='function'){ ch.destroy(); } }

let RECIPES_BY_ID = {};   // { "1": "Spaghetti Carbonara", ... }
let USERS_BY_ID   = {};   // { "uuid-...": "ronresh", "guest":"guest", ... }

async function ref(){try{
  const c=await getSummary();
  // Totals
  const totalViews = sum(c?.total?.recipe_views||{});
  const distinctUsers = Object.keys(c?.users||{}).length;
  let totalCreates = 0;
  for (const [,u] of Object.entries(c?.users||{})) {
    totalCreates += (u?.create_recipe?.mealdb||0);
  }


  // Users table: rows + totals row in <tfoot> + distinct users note
  let tLogins=0, tCreates=0, tViews=0;
  const usersEntries = Object.entries(c?.users||{});
  const usersRows = usersEntries.map(([u,d])=>{
    const logins = d?.app_logins || 0;
    const creates = (d?.create_recipe?.mealdb || 0);
    const views   = sum(d?.recipe_views || {});
    tLogins += logins; tCreates += creates; tViews += views;
    const uname = USERS_BY_ID[u] || u;
    return [uname, logins, creates, views];
  }).sort((a,b)=> (b[1]-a[1]) || (b[3]-a[3]));
  fill('#tbl-users', usersRows);
  document.getElementById('u-total-logins').textContent = tLogins;
  document.getElementById('u-total-creates').textContent = tCreates;
  document.getElementById('u-total-views').textContent   = tViews;
  document.getElementById('users-count').textContent = `Distinct Users: ${usersEntries.length}`;

  // Top recipes table
  const top=Object.entries(c?.total?.recipe_views||{}).sort((a,b)=>b[1]-a[1]);
  fill('#tbl-rv', top.slice(0,20).map(([id,v])=>[ (RECIPES_BY_ID[id]||id), v ]));

  // Labels table
  const lbs=Object.entries(c?.labels||{}).sort((a,b)=>b[1]-a[1]);
  fill('#tbl-lb', lbs);

  // ---- Interactions per user (Manual vs Voice) ----
  const userLabels = [];
  const manualData = [];
  const voiceData  = [];
  for (const [uid,u] of Object.entries(c?.users||{})) {
    const uname = USERS_BY_ID[uid] || uid;
    userLabels.push(uname);
    manualData.push(u?.interactions?.manual || 0);
    voiceData.push(u?.interactions?.voice  || 0);
  }

  // ----- Charts -----
  if (window.Chart){
    // Create vs Views: centered pie
    const pie2=document.getElementById('chartCreateVsViewsPie');
    if(pie2){
      let creates=0;
      for(const [,u] of Object.entries(c?.users||{})){
        creates += (u?.create_recipe?.mealdb||0);
      }
      ensureDestroy(chartCreateVsViewsPie);
      chartCreateVsViewsPie=new Chart(pie2,{
        type:'pie',
        data:{labels:['Creates (MealDB)','Views'],datasets:[{data:[creates, totalViews]}]},
        options:{}
      });
    }

    // Top recipes: bar histogram (left-aligned)
    const barEl=document.getElementById('chartTopRecipesBar');
    if(barEl){
      const labels=top.slice(0,10).map(([id])=> (RECIPES_BY_ID[id]||id) );
      const data=top.slice(0,10).map(([,v])=>v);
      ensureDestroy(chartTopBar);
      chartTopBar=new Chart(barEl,{
        type:'bar',
        data:{labels,datasets:[{label:'Views',data}]},
        options:{plugins:{legend:{display:false}}}
      });
    }

    // Labels: centered pie
    const pieEl=document.getElementById('chartLabelsPie');
    if(pieEl){
      const labels=lbs.map(([k])=>k);
      const data=lbs.map(([,v])=>v);
      ensureDestroy(chartLabelsPie);
      chartLabelsPie=new Chart(pieEl,{type:'pie',data:{labels,datasets:[{data}]},options:{}});
    }

    // Interaction Types per User: grouped bar (Manual vs Voice)
    const interBarEl = document.getElementById('chartInteractionsBar');
    if (interBarEl){
      ensureDestroy(chartInteractionsBar);
      chartInteractionsBar = new Chart(interBarEl, {
        type: 'bar',
        data: {
          labels: userLabels,
          datasets: [
            { label:'Manual', data: manualData },
            { label:'Voice',  data: voiceData  }
          ]
        },
        options: {
          responsive: true,
          plugins:{ legend:{ position:'top' } },
          scales:{ x:{ stacked:false }, y:{ beginAtZero:true } }
        }
      });
    }
  }
}catch(e){console.error(e)}
}

// Initial load: fetch meta once, then start refreshing summary every 10s
(async function init(){
  try{
    const meta = await getMeta();
    RECIPES_BY_ID = meta.recipesById || {};
    USERS_BY_ID   = meta.usersById   || {};
  }catch(e){ console.warn('meta failed', e); }
  await ref();
  setInterval(ref,10000);
})();
</script>
</body></html>
"""

@router.get("/meta")
def meta(_=Depends(guard)):
    """
    Returns mapping objects to render names instead of IDs on the dashboard:
    - recipesById: { "<id>": "<title>", ... }
    - usersById:   { "<id>": "<username>", ... }
    """
    backend_dir = Path(__file__).resolve().parents[1]
    static_dir  = backend_dir / "static"
    data_dir    = backend_dir / "data"
    recipes_index = static_dir / "data" / "recipes_db.json"

    # 1) Try to import USERS_PATH from auth.store (single source of truth)
    users_candidates = []
    try:
        try:
            from backend.auth.store import USERS_PATH as AUTH_USERS_PATH  # type: ignore
        except ModuleNotFoundError:
            from auth.store import USERS_PATH as AUTH_USERS_PATH  # type: ignore
        if AUTH_USERS_PATH:
            users_candidates.append(Path(AUTH_USERS_PATH))
    except Exception:
        pass
    # 2) Fallback common paths
    users_candidates += [
        data_dir / "users.json",
        static_dir / "data" / "users.json",
        backend_dir / "users.json",
        backend_dir / "auth" / "users.json",
    ]

    recipes_by_id: dict[str, str] = {}
    users_by_id: dict[str, str]   = {}

    # Build recipes mapping
    try:
        if recipes_index.exists():
            idx = json.loads(recipes_index.read_text(encoding="utf-8"))
            for row in idx:
                rid = str(row.get("id"))
                title = row.get("title") or row.get("name") or rid
                if rid:
                    recipes_by_id[rid] = title
    except Exception:
        pass

    # Find first existing users.json and parse flexibly
    users_path = next((p for p in users_candidates if p and p.exists()), None)
    try:
        if users_path and users_path.exists():
            raw = json.loads(users_path.read_text(encoding="utf-8"))
            # Accept either a list or an object with "users" array
            arr = raw.get("users") if isinstance(raw, dict) and "users" in raw else raw
            if isinstance(arr, list):
                for u in arr:
                    uid = str(u.get("id") or u.get("user_id") or u.get("uuid") or "")
                    # Prefer 'username', fallback to 'name', then email prefix
                    uname = (
                        u.get("username") or
                        u.get("name") or
                        (u.get("email", "").split("@")[0] if isinstance(u.get("email"), str) else "")
                    )
                    if uid:
                        users_by_id[uid] = uname or uid
    except Exception:
        pass

    # Always map 'guest'
    users_by_id.setdefault("guest", "guest")
    return {"recipesById": recipes_by_id, "usersById": users_by_id}