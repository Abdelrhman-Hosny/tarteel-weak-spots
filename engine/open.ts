// Opens a page or a file in the person's usual browser.
import { execFile } from 'node:child_process';

export function openInBrowser(target: string) {
  const [command, ...rest] = process.platform === 'darwin' ? ['open', target] : process.platform === 'win32' ? ['cmd', '/c', 'start', '', target] : ['xdg-open', target];
  execFile(command, rest, () => {});
}
