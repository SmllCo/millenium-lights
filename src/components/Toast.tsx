import { useEffect, useRef, useState } from 'react';
import { onToast } from '../lib/toast';

export function Toast() {
  const [text, setText] = useState('');
  const [on, setOn] = useState(false);
  const t = useRef<any>(null);
  useEffect(() => onToast((s) => { setText(s); setOn(true); clearTimeout(t.current); t.current = setTimeout(() => setOn(false), 2600); }), []);
  return <div className={'toast' + (on ? ' on' : '')} role="status">{text}</div>;
}
