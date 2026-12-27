import {expect} from '@playwright/test';

// The write runs under a cross-tab lock. Wait for the app's acknowledgement
// before reading storage or deliberately reloading straight after an edit.
export async function savedText(page){
  await expect(page.locator('#saveStatus')).toHaveText('Saved on this device');
  return page.evaluate(() => localStorage.getItem('event-flow-designer-state-v1'));
}

export async function saved(page){
  return JSON.parse(await savedText(page));
}
