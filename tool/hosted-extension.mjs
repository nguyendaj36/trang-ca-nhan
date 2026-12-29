import { strToU8, zipSync } from './vendor/fflate.mjs?v=cbd37085dc';
import extensionSources from './vendor/extension-sources.mjs?v=cbd37085dc';

export function hostedExtension(origin, viewPaths) {
  const target = new URL(origin);
  if (target.protocol !== 'https:' || target.port) throw new Error('Mở công cụ qua địa chỉ HTTPS của hosting.');
  target.search = '';
  target.hash = '';
  if (!target.pathname.endsWith('/')) target.pathname += '/';
  const hostPattern = `${target.origin}/*`;
  const paths = viewPaths ? { ...viewPaths, legacy: target.pathname } : { collect: target.pathname };
  const manifest = JSON.parse(extensionSources['manifest.json']);
  manifest.name = 'Lấy bài tập TOEIC từ Chrome (online)';
  const sourcePatterns = new Set(manifest.content_scripts[0].matches);
  manifest.host_permissions = [hostPattern, ...manifest.host_permissions.filter((pattern) => !sourcePatterns.has(pattern))];
  manifest.content_scripts[0].matches = [hostPattern];
  const files = {
    ...extensionSources,
    'manifest.json': JSON.stringify(manifest, null, 2),
    'tool-config.js': `globalThis.englishToolConfig = ${JSON.stringify({ launchUrl: target.href, allowedOrigins: [target.origin], toolPaths: { [target.origin]: paths } })};`,
    'CAI-DAT.txt': 'Giải nén ZIP. Trong Chrome, mở chrome://extensions, bật Chế độ dành cho nhà phát triển, bấm Tải tiện ích đã giải nén và chọn thư mục có manifest.json.',
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, contents]) => [name, strToU8(contents)])));
}
