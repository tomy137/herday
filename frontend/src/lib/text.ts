// SPDX-License-Identifier: AGPL-3.0-or-later

export const capitalize = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
export const firstSentence = (text: string) => {
  const end = text.indexOf('. ');
  return end === -1 ? text : text.slice(0, end + 1);
};
