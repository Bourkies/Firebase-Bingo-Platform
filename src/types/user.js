import { z } from 'zod';
export const UserRoleSchema = z.enum(['admin', 'mod', 'captain', 'player']);
export const PrivilegedViewModeSchema = z.enum(['competitor', 'god_view']);
export const UserProfileSchema = z.object({
    discordId: z.string().min(1, 'Discord ID is required'),
    username: z.string().min(1, 'Username is required'),
    displayName: z.string().min(1, 'Display name is required'),
    avatarUrl: z.string().url().optional().nullable(),
    roles: z.array(UserRoleSchema).default(['player']),
    teamId: z.string().nullable().default(null),
    isNameLocked: z.boolean().default(false),
    hasSetDisplayName: z.boolean().default(false),
    privilegedViewMode: PrivilegedViewModeSchema.default('competitor'),
    createdAt: z.number().default(() => Date.now()),
    updatedAt: z.number().default(() => Date.now()),
});
export function isUserAdmin(profile) {
    if (!profile)
        return false;
    return profile.roles.includes('admin');
}
export function isUserMod(profile) {
    if (!profile)
        return false;
    return profile.roles.includes('admin') || profile.roles.includes('mod');
}
export function isUserCaptain(profile, teamId) {
    if (!profile)
        return false;
    if (isUserAdmin(profile))
        return true;
    if (!profile.roles.includes('captain'))
        return false;
    if (teamId && profile.teamId !== teamId)
        return false;
    return true;
}
