<?php

namespace App\Support;

/**
 * Granular role-based permissions. Ported from the original @pryntkit/auth permissions.
 *
 * Each statement is a resource mapped to its allowed actions. A user's `role` column is a
 * comma-separated list of role names; their effective permissions are the union of those roles.
 * super_admin is granted every declared action automatically.
 */
class Permissions
{
    public const MIN_PASSWORD_LENGTH = 10;

    /** Resource => allowed actions. */
    public const STATEMENTS = [
        // Better Auth admin-plugin equivalents (user/session management).
        'user' => ['create', 'list', 'set-role', 'ban', 'impersonate', 'delete', 'set-password', 'get', 'update'],
        'session' => ['list', 'revoke', 'delete'],

        'template' => ['read', 'create', 'update', 'publish', 'archive', 'delete', 'import'],
        'category' => ['manage'],
        'bundle' => ['read', 'manage'],
        'customer' => ['read', 'export'],
        'role' => ['assign'],
        'segment' => ['read', 'manage'],
        'order' => ['read', 'refund'],
        'payment' => ['read', 'reconcile'],
        'entitlement' => ['read', 'grant', 'revoke'],
        'printOrder' => ['read', 'update', 'quote', 'assign', 'cancel'],
        'printCatalog' => ['read', 'manage'],
        'pricing' => ['read', 'manage'],
        'production' => ['read', 'operate', 'qc', 'schedule'],
        'fulfillment' => ['read', 'dispatch', 'verify_pickup'],
        'cost' => ['read', 'manage'],
        'campaign' => ['read', 'manage'],
        'integration' => ['read', 'manage'],
        'notification' => ['manage'],
        'ai' => ['read', 'manage'],
        'bulkJob' => ['read', 'manage'],
        'review' => ['read', 'moderate'],
        'support' => ['read', 'reply', 'assign', 'manage', 'internal_note'],
        'analytics' => ['read'],
        'audit' => ['read'],
        'settings' => ['manage'],
    ];

    public const ROLE_NAMES = [
        'super_admin', 'template_designer', 'print_manager', 'print_operator',
        'finance_manager', 'dispatch_officer', 'support_agent', 'marketing_manager', 'customer',
    ];

    public const ROLE_LABELS = [
        'super_admin' => 'Super Admin',
        'template_designer' => 'Template Designer',
        'print_manager' => 'Print Manager',
        'print_operator' => 'Print Operator',
        'finance_manager' => 'Finance Manager',
        'dispatch_officer' => 'Dispatch Officer',
        'support_agent' => 'Support Agent',
        'marketing_manager' => 'Marketing Manager',
        'customer' => 'Customer',
    ];

    /** Per-role grants (resource => actions). super_admin is filled in by allPermissions(). */
    private const ROLE_GRANTS = [
        'template_designer' => [
            'template' => ['read', 'create', 'update', 'publish', 'archive', 'import'],
            'category' => ['manage'],
            'bundle' => ['read'],
            'analytics' => ['read'],
        ],
        'print_manager' => [
            'printOrder' => ['read', 'update', 'quote', 'assign', 'cancel'],
            'printCatalog' => ['read', 'manage'],
            'pricing' => ['read', 'manage'],
            'production' => ['read', 'operate', 'qc', 'schedule'],
            'fulfillment' => ['read', 'dispatch', 'verify_pickup'],
            'cost' => ['read', 'manage'],
            'bulkJob' => ['read'],
            'customer' => ['read'],
            'analytics' => ['read'],
        ],
        'print_operator' => [
            'printOrder' => ['read', 'update'],
            'printCatalog' => ['read'],
            'production' => ['read', 'operate', 'qc'],
        ],
        'finance_manager' => [
            'order' => ['read', 'refund'],
            'payment' => ['read', 'reconcile'],
            'entitlement' => ['read'],
            'printOrder' => ['read'],
            'pricing' => ['read'],
            'cost' => ['read', 'manage'],
            'customer' => ['read', 'export'],
            'analytics' => ['read'],
            'audit' => ['read'],
        ],
        'dispatch_officer' => [
            'printOrder' => ['read'],
            'fulfillment' => ['read', 'dispatch', 'verify_pickup'],
        ],
        'support_agent' => [
            'user' => ['list', 'get'],
            'session' => ['list'],
            'customer' => ['read'],
            'order' => ['read'],
            'payment' => ['read'],
            'entitlement' => ['read'],
            'printOrder' => ['read'],
            'bulkJob' => ['read'],
            'support' => ['read', 'reply', 'assign', 'internal_note'],
            'review' => ['read'],
        ],
        'marketing_manager' => [
            'template' => ['read'],
            'campaign' => ['read', 'manage'],
            'segment' => ['read', 'manage'],
            'notification' => ['manage'],
            'bundle' => ['read', 'manage'],
            'review' => ['read', 'moderate'],
            'customer' => ['read'],
            'ai' => ['read'],
            'analytics' => ['read'],
        ],
        'customer' => [],
    ];

    /** Every action on every resource (super_admin). */
    public static function allPermissions(): array
    {
        return self::STATEMENTS;
    }

    /** Grants for a single role name, or [] if unknown. */
    public static function grantsFor(string $role): array
    {
        if ($role === 'super_admin') {
            return self::allPermissions();
        }

        return self::ROLE_GRANTS[$role] ?? [];
    }

    public static function isRoleName(string $value): bool
    {
        return in_array($value, self::ROLE_NAMES, true);
    }

    /**
     * Parse the comma-separated role column into known role names.
     * Unknown roles are dropped; empty input defaults to ["customer"].
     *
     * @return string[]
     */
    public static function parseRoles(?string $role): array
    {
        if (! $role) {
            return ['customer'];
        }

        $parsed = array_values(array_unique(array_filter(
            array_map('trim', explode(',', $role)),
            fn ($r) => self::isRoleName($r),
        )));

        return $parsed ?: ['customer'];
    }

    /** @param string[] $list */
    public static function serializeRoles(array $list): string
    {
        $unique = array_values(array_unique($list));

        return implode(',', $unique ?: ['customer']);
    }

    public static function isStaff(?string $role): bool
    {
        foreach (self::parseRoles($role) as $r) {
            if ($r !== 'customer') {
                return true;
            }
        }

        return false;
    }

    /**
     * True when every requested action is granted by at least one of the user's roles.
     *
     * @param  array<string, string[]>  $request  resource => actions
     */
    public static function hasPermission(?string $role, array $request): bool
    {
        if (empty($request)) {
            return false;
        }

        $roles = self::parseRoles($role);

        foreach ($request as $resource => $actions) {
            foreach ($actions as $action) {
                $granted = false;
                foreach ($roles as $name) {
                    $grants = self::grantsFor($name);
                    if (in_array($action, $grants[$resource] ?? [], true)) {
                        $granted = true;
                        break;
                    }
                }
                if (! $granted) {
                    return false;
                }
            }
        }

        return true;
    }
}
