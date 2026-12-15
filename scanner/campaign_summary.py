import psycopg2, os, sys
from dotenv import load_dotenv
from pathlib import Path
campaign_id = sys.argv[1] if len(sys.argv) > 1 else 'advertiser_a_campaign'
# Load ~/gnomon/.env, then scanner/.env if present.
load_dotenv(Path.home() / 'gnomon' / '.env')
load_dotenv(Path(__file__).parent / '.env')
conn = psycopg2.connect(os.getenv('DATABASE_URL'))
cur = conn.cursor()

cur.execute("""
    SELECT
        d.publisher_domain,
        SUM(d.impressions)                                                      AS total_impr,
        SUM(ROUND((d.impressions::numeric * COALESCE(m.avg_gnomon_score,0)) / 100, 0))  AS attn_impr,
        MAX(CASE WHEN d.device='desktop' THEN m.avg_gnomon_score END)                   AS desktop_gnomon,
        MAX(CASE WHEN d.device='mobile'  THEN m.avg_gnomon_score END)                   AS mobile_gnomon,
        MAX(CASE WHEN d.device='tablet'  THEN m.avg_gnomon_score END)                   AS tablet_gnomon,
        MAX(CASE WHEN d.device='desktop' THEN d.impressions END)               AS desktop_impr,
        MAX(CASE WHEN d.device='mobile'  THEN d.impressions END)               AS mobile_impr,
        MAX(CASE WHEN d.device='tablet'  THEN d.impressions END)               AS tablet_impr,
        MAX(CASE WHEN m.avg_gnomon_score IS NOT NULL THEN 1 ELSE 0 END)                 AS has_gnomon,
        -- MRC: % of scanned slots meeting MRC standard (≥50% in-view, ≥1s display/2s video)
        MAX(m.pct_mrc)                                                          AS pct_mrc,
        -- Gnomon Premium: % of scanned slots meeting Gnomon standard (≥75% in-view, longer dwell)
        MAX(m.pct_premium)                                                      AS pct_premium,
        -- GroupM: % of scanned slots 100% in-view ≥1s
        MAX(m.pct_groupm)                                                       AS pct_groupm
    FROM live_delivery d
    LEFT JOIN (
        SELECT campaign_id,
               REPLACE(publisher_domain,'www.','') AS publisher_domain,
               device,
               ROUND(AVG(gnomon_score),1) AS avg_gnomon_score,
               ROUND(100.0 * SUM(CASE WHEN viewable_mrc            THEN 1 ELSE 0 END)::numeric / COUNT(*), 1) AS pct_mrc,
               ROUND(100.0 * SUM(CASE WHEN viewable_gnomon_premium THEN 1 ELSE 0 END)::numeric / COUNT(*), 1) AS pct_premium,
               ROUND(100.0 * SUM(CASE WHEN viewable_groupm         THEN 1 ELSE 0 END)::numeric / COUNT(*), 1) AS pct_groupm
        FROM modeled_placements
        GROUP BY campaign_id, REPLACE(publisher_domain,'www.',''), device
    ) m ON m.campaign_id = d.campaign_id
       AND m.publisher_domain = d.publisher_domain
       AND m.device = d.device
    WHERE d.campaign_id = %s
    GROUP BY d.publisher_domain
    ORDER BY total_impr DESC
""", (campaign_id,))

rows = cur.fetchall()
conn.close()

total_impr   = int(sum(r[1] for r in rows))
total_attn   = float(sum(r[2] for r in rows))
eff_campaign = round(total_attn / total_impr * 100, 1) if total_impr else 0

# Scanned-only weighted Gnomon Score — excludes unscanned domains so 0 doesn't drag average
scanned_rows = [r for r in rows if r[9]]
scanned_impr = int(sum(r[1] for r in scanned_rows))
scanned_attn = float(sum(r[2] for r in scanned_rows))
eff_scanned  = round(scanned_attn / scanned_impr * 100, 1) if scanned_impr else 0
unscanned_impr = total_impr - scanned_impr

# Campaign-level viewability rates (scanned slots only)
cur2 = psycopg2.connect(os.getenv('DATABASE_URL')).cursor()
cur2.execute("""
    SELECT
        COUNT(*)                                                                      AS total_slots,
        ROUND(100.0 * SUM(CASE WHEN viewable_mrc            THEN 1 ELSE 0 END)::numeric / COUNT(*), 1) AS pct_mrc,
        ROUND(100.0 * SUM(CASE WHEN viewable_gnomon_premium THEN 1 ELSE 0 END)::numeric / COUNT(*), 1) AS pct_premium,
        ROUND(100.0 * SUM(CASE WHEN viewable_groupm         THEN 1 ELSE 0 END)::numeric / COUNT(*), 1) AS pct_groupm
    FROM modeled_placements
    WHERE campaign_id = %s
""", (campaign_id,))
vrow = cur2.fetchone()
total_slots, camp_mrc, camp_premium, camp_groupm = vrow
cur2.connection.close()

print(f"{campaign_id} — cross-device Gnomon Score summary")
print(f"Total impressions        : {total_impr:,}")
print(f"Scanned impressions      : {scanned_impr:,}  ({round(scanned_impr/total_impr*100,1)}% of campaign)")
print(f"Unscanned impressions    : {unscanned_impr:,}  ({round(unscanned_impr/total_impr*100,1)}% — excluded from the Gnomon Score)")
print(f"Attention impressions    : {int(scanned_attn):,}")
print()
print(f"  Effective Gnomon Score (scanned domains only) : {eff_scanned}")
print(f"  Effective Gnomon Score (all incl. unscanned)  : {eff_campaign}  <-- suppressed by unmeasured domains")
print()
print(f"  Viewability across {total_slots} scanned slots:")
print(f"    MRC compliant (≥50% in-view, ≥1s/2s)    : {camp_mrc}%")
print(f"    Gnomon Premium (≥75% in-view, longer dwell): {camp_premium}%")
print(f"    GroupM (100% in-view, ≥1s)               : {camp_groupm}%")
print()
print(f"{'Domain':<35} {'TotalImpr':>10} {'AttnImpr':>10} {'Score':>7}  {'Dsk':>5} {'Mob':>5} {'Tab':>5}  {'MRC%':>6} {'Prem%':>6}  {'DskImpr':>9} {'MobImpr':>9} {'TabImpr':>9}")
print('='*145)

scanned = []
no_scan = []

for r in rows:
    domain, total, attn, d_score, m_score, t_score, d_i, m_i, t_i, has, pct_mrc, pct_prem, pct_grp = r
    total = int(total)
    attn  = float(attn)
    eff     = round(float(attn) / total * 100, 1) if total else 0
    eff_s   = f'{eff:.1f}'            if eff      else '0.0'
    d_score_text = f'{float(d_score):.1f}'  if d_score    else '—'
    m_score_text = f'{float(m_score):.1f}'  if m_score    else '—'
    t_score_text = f'{float(t_score):.1f}'  if t_score    else '—'
    d_i_s   = f'{int(d_i):,}'        if d_i      else '—'
    m_i_s   = f'{int(m_i):,}'        if m_i      else '—'
    t_i_s   = f'{int(t_i):,}'        if t_i      else '—'
    mrc_s   = f'{float(pct_mrc):.0f}%'  if pct_mrc  is not None else '—'
    prem_s  = f'{float(pct_prem):.0f}%' if pct_prem is not None else '—'
    row_str = f"{domain:<35} {total:>10,} {int(attn):>10,} {eff_s:>7}  {d_score_text:>5} {m_score_text:>5} {t_score_text:>5}  {mrc_s:>6} {prem_s:>6}  {d_i_s:>9} {m_i_s:>9} {t_i_s:>9}"
    if has:
        scanned.append(row_str)
    else:
        no_scan.append((row_str, domain, total))

for s in scanned:
    print(s)

print()
print(f"--- NO GNOMON SCORE ({len(no_scan)} domains) ---")
for s, d, t in no_scan:
    print(s)

print('='*145)
print(f"{'SCANNED TOTALS':<35} {scanned_impr:>10,} {int(scanned_attn):>10,} {eff_scanned:>7}  {'':>5} {'':>5} {'':>5}  {str(camp_mrc)+'%':>6} {str(camp_premium)+'%':>6}")
print(f"{'ALL TOTALS (incl. unscanned)':<35} {total_impr:>10,} {int(total_attn):>10,} {eff_campaign:>7}")
print()
print(f"Unscanned budget (no Gnomon Score)   : {unscanned_impr:,} impressions ({round(unscanned_impr/total_impr*100,1)}% of campaign)")
print(f"Scanned budget (Gnomon Score exists) : {scanned_impr:,} impressions ({round(scanned_impr/total_impr*100,1)}% of campaign)")
print(f"Attention impressions from scanned: {int(scanned_attn):,}  (effective Gnomon Score {eff_scanned} on measured inventory)")
print()
print(f"Viewability standards (campaign total, {total_slots} slots):")
print(f"  MRC compliant      : {camp_mrc}%  — industry floor (50% in-view, 1s display / 2s video)")
print(f"  Gnomon Premium     : {camp_premium}%  — Gnomon Premium standard (75% in-view, 2s display / 3s video)")
print(f"  GroupM standard    : {camp_groupm}%  — 100% in-view, 1s+")
