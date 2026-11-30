import { useApp } from '../AppContext';
import { AboutContent } from '../components/AboutContent';
import { SheetHead } from '../components/Sheet';

export function AboutPanel() {
  const { close, open } = useApp();
  return (
    <>
      <SheetHead title="One world. One fandom." onClose={close} />
      <div className="sh-b"><AboutContent onContact={() => open({ kind: 'contact' })} /></div>
    </>
  );
}
