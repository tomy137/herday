// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import i18n from '../i18n';

// Tests read the French copy, whatever the machine's locale.
await i18n.changeLanguage('fr');

afterEach(() => cleanup());
