import { useEffect, useState } from 'react';
import { useApp } from '../AppContext';
import { LightStick } from '../components/LightStick';
import { SheetHead } from '../components/Sheet';
import { cname } from '../lib/countries';
import { details, isDetail, LightDetail, LightPoint, mine as mineStore, store } from '../lib/store';
import { toast } from '../lib/toast';
import { dateStr } from '../lib/util';
import { milestoneFor, ordinal } from '../lib/milestones';

export function LightPanel({ light, mine }: { light: LightPoint; mine?: boolean }) {
  const { close, open, discover, map } = useApp();
  const [d, setD] = useState<LightDetail | null | 'missing'>(null);
  const [reported, setReported] = useState<0 | 1 | 2>(0);
  useEffect(() => {
    let live = true;
    details(light.id).then((x) => { if (live) setD(isDetail(x) ? x : 'missing'); }).catch(() => live && setD('missing'));
    return () => { live = false; };
  }, [light.id]);
  useEffect(() => { if (d && d !== 'missing') document.title = `${d.name || 'A BSB Army fan'} · ${cname(d.country)} | Millennium Lights`; }, [d]);

  if (d === 'missing') return (<><SheetHead title="This lightstick isn’t available" onClose={close} /><div className="sh-b"><p className="prose" style={{ color: '#c9d5ea', margin: 0 }}>It may have been removed.</p></div></>);
  if (!d) return (
    <>
      <SheetHead title="A BSB Army fan" onClose={close} />
      <div className="sh-b"><div className="ld"><LightStick color={light.color} /><div><div className="meta">{cname(light.country)}</div><p className="msg" style={{ color: 'var(--ink2)' }}>Opening this lightstick…</p></div></div></div>
    </>
  );
  const isMine = mine || mineStore.all().some((x) => x.id === d.id);
  const where = [d.city, cname(d.country)].filter(Boolean).join(', ');
  const report = () => {
    if (reported === 0) return setReported(1);
    store.report(d.id).then(() => toast('Thanks — a moderator will take a look.')).catch(() => toast('Could not send the report. Try again later.'));
    setReported(2);
  };
  const canEdit = isMine && mineStore.all().some((x) => x.id === d.id && x.token);
  return (
    <>
      <SheetHead title={d.name || 'A BSB Army fan'} onClose={close} />
      <div className="sh-b">
        <div className="ld">
          <LightStick color={d.color} />
          <div>
            <div className="meta">{where}</div>
            {d.since ? <div className="meta">Fan since {d.since}</div> : null}
            <div className="meta">Lit on {dateStr(d.at)}</div>
            <p className="msg">{d.msg}</p>
          </div>
        </div>
        {isMine && milestoneFor(d.id) ? (
          <button className="ms-badge" onClick={() => open({ kind: 'milestone-mine', t: milestoneFor(d.id)!.threshold, id: d.id })}>
            ✦ You lit our {ordinal(milestoneFor(d.id)!.threshold)} light — see your milestone card
          </button>
        ) : null}
        <div className="acts">
          <button className="ghost" onClick={() => open({ kind: 'share', light: d })}>Share</button>
          {canEdit
            ? <button className="ghost" onClick={() => open({ kind: 'edit', id: d.id })}>Edit my lightstick</button>
            : <button className="ghost" onClick={() => discover(d.id)}>Discover another light</button>}
        </div>
        <p style={{ margin: '14px 0 0', display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <button className="link" onClick={() => { close(); map.current?.reset(); }}>Back to the world</button>
          {canEdit ? <button className="link" onClick={() => discover(d.id)}>Discover another light</button> : null}
          {isMine ? null : <button className="link" disabled={reported === 2} onClick={report}>{reported === 0 ? 'Report' : reported === 1 ? 'Report this message?' : 'Reported'}</button>}
        </p>
      </div>
    </>
  );
}
