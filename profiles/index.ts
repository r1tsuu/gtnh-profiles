// Every built-in profile, in the order `gtnhp list` shows them.
import type { ClientProfile, Profile } from 'gtnh-profiles'
import faithfulComplementary from './clients/gtnh-2.9.2-faithful-complementary.ts'
import rtgRelaxed from './servers/gtnh-2.9.2-rtg-relaxed.ts'

export const servers: Profile[] = [rtgRelaxed]
export const clients: ClientProfile[] = [faithfulComplementary]
