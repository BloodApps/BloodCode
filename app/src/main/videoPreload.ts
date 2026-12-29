const electronApi = require('electron') as typeof import('electron');

electronApi.contextBridge.exposeInMainWorld('bloodv', {
  job: (): Promise<unknown> => electronApi.ipcRenderer.invoke('bloodv:job'),
  read: (name: string): Promise<unknown> => electronApi.ipcRenderer.invoke('bloodv:read', name),
  speak: (lines: string[]): Promise<unknown> => electronApi.ipcRenderer.invoke('bloodv:speak', { lines }),
  frame: (i: number): Promise<unknown> => electronApi.ipcRenderer.invoke('bloodv:frame', i),
  progress: (p: number): void => electronApi.ipcRenderer.send('bloodv:progress', p),
  done: (r: unknown): Promise<void> => electronApi.ipcRenderer.invoke('bloodv:done', r),
});
