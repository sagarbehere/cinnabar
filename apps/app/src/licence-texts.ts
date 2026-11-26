// [UI-117] ADR 235 decision 6: the licence texts Help → About → Licence shows, the repository's own files bundled with
// the app (so they read offline and name no address), loaded only when the page opens; and the generated list of the
// open-source packages the app contains.
import type { OpenSourceList } from '@cinnabar/core/app-info';
export interface LicenceText {
  title: string;
  text: string;
}

export async function licenceTexts(): Promise<LicenceText[]> {
  const [agpl, permission, mit] = await Promise.all([
    import('../../../LICENSE?raw'),
    import('../../../LICENSE-APP-STORE-EXCEPTION.md?raw'),
    import('../../../packages/filter/LICENSE?raw'),
  ]);
  return [
    { title: 'GNU Affero General Public License 3.0', text: agpl.default },
    { title: 'The permission for app stores', text: permission.default },
    { title: 'The filter language: MIT License', text: mit.default },
  ];
}

/** [UI-117] ADR 235 decision 8: *All open-source licences*, made when this build was made, loaded only when its page opens. */
export async function openSourceLicences(): Promise<OpenSourceList> {
  return (await import('virtual:open-source-licences')).default;
}
