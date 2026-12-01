import { useApp } from '../AppContext';
import { CopyLink } from '../components/CopyLink';
import { SheetHead } from '../components/Sheet';
import { lightLink } from '../lib/share';
import { DET, LightPoint } from '../lib/store';
import { Social } from '../components/Social';

export function PublishedPanel({ light }: { light: LightPoint }) {
  const { close, open, openLight, map } = useApp();
  return (
    <>
      <SheetHead title="You’re part of something larger than life!" onClose={close} />
      <div className="sh-b">
        <p className="prose" style={{ margin: '0 0 14px', color: '#c9d5ea' }}>Your lightstick is now shining alongside fans around the world.</p>
        <button className="primary" onClick={() => open({ kind: 'share', light: DET.get(light.id) || null })}>Share my lightstick</button>
        <div className="acts" style={{ marginTop: 8 }}>
          <button className="ghost" onClick={() => openLight(light, { mine: true })}>Find my lightstick</button>
          <button className="ghost" onClick={() => { close(); map.current?.reset(); }}>Back to the world</button>
        </div>
        <span className="lbl">Save your link</span>
        <CopyLink link={lightLink(light.id)} aria="Your lightstick link" />
        <p className="note" style={{ textAlign: 'left' }}>Open it on any device to find your lightstick again. To change your name, city or message later, use <b>Find my lightstick</b> on this device.</p>
        <Social label="Follow for updates" />
      </div>
    </>
  );
}
export function PendingPanel({ id }: { id: string }) {
  const { close } = useApp();
  return (
    <>
      <SheetHead title="Your lightstick has been lit!" onClose={close} />
      <div className="sh-b">
        <p className="prose" style={{ margin: '0 0 14px', color: '#c9d5ea' }}>Your message is awaiting approval before joining the world map.</p>
        <span className="lbl" style={{ marginTop: 4 }}>Save your link</span>
        <CopyLink link={lightLink(id)} aria="Your lightstick link" />
        <p className="note" style={{ textAlign: 'left' }}>Once approved, this link will take you straight to your lightstick.</p>
        <button className="primary" style={{ marginTop: 18 }} onClick={close}>Back to the world</button>
      </div>
    </>
  );
}
export function UnavailablePanel() {
  const { close, open } = useApp();
  return (
    <>
      <SheetHead title="This lightstick isn’t available" onClose={close} />
      <div className="sh-b">
        <p className="prose" style={{ color: '#c9d5ea', margin: 0 }}>It may have been removed. There are plenty of other lights to discover across the world.</p>
        <button className="primary" style={{ marginTop: 18 }} onClick={() => open({ kind: 'explore' })}>Explore lights</button>
      </div>
    </>
  );
}
export function AwaitingPanel() {
  const { close } = useApp();
  return (
    <>
      <SheetHead title="Almost there" onClose={close} />
      <div className="sh-b"><p className="prose" style={{ color: '#c9d5ea', margin: 0 }}>This lightstick is awaiting approval before joining the world map.</p></div>
    </>
  );
}
