// Runs after `vite build`: renders the app to real HTML so search engines and link previews
// get the full page (title, H1, tagline, About text, metadata) without running JavaScript.
import { readFileSync, writeFileSync } from 'node:fs';
import { renderToString } from 'react-dom/server';
import App from '../src/App';
import { ABOUT_JSONLD, ABOUT_SEO } from './seo';

const DIST = process.env.DIST || 'dist';
const tpl = readFileSync(DIST + '/index.html', 'utf8');
if (!tpl.includes('<!--app-html-->')) throw new Error('dist/index.html is missing the <!--app-html--> placeholder');
const render = (path: string) => renderToString(<App initialPath={path} />);

writeFileSync(DIST + '/index.html', tpl.replace('<!--app-html-->', render('/')));
const about = tpl
  .replace(/<!--SEO:START-->[\s\S]*?<!--SEO:END-->/, () => ABOUT_SEO)
  .replace(/<!--JSONLD:START-->[\s\S]*?<!--JSONLD:END-->/, () => '<!--JSONLD:START-->\n' + ABOUT_JSONLD + '\n<!--JSONLD:END-->')
  .replace('<!--app-html-->', render('/about'));
writeFileSync(DIST + '/about.html', about);
console.log('prerendered ' + DIST + '/index.html and ' + DIST + '/about.html');
