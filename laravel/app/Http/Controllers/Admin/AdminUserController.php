<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminUserController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $query = User::query()->orderByDesc('created_at');

        if ($q = $request->query('q')) {
            $query->where(fn ($w) => $w->where('name', 'like', "%$q%")->orWhere('email', 'like', "%$q%"));
        }
        if ($role = $request->query('role')) {
            $query->where('role', 'like', "%$role%");
        }

        $page = $query->paginate(min((int) $request->query('perPage', 20), 50));

        return response()->json([
            'data' => collect($page->items())->map(fn (User $u) => [
                'id' => $u->id,
                'name' => $u->name,
                'email' => $u->email,
                'role' => $u->role,
                'roles' => $u->roles(),
                'isStaff' => $u->isStaff(),
                'accountType' => $u->account_type,
                'banned' => $u->banned,
                'createdAt' => $u->created_at?->toIso8601String(),
            ])->all(),
            'meta' => ['page' => $page->currentPage(), 'lastPage' => $page->lastPage(), 'total' => $page->total()],
            'availableRoles' => collect(Permissions::ROLE_NAMES)->map(fn ($r) => ['name' => $r, 'label' => Permissions::ROLE_LABELS[$r]])->all(),
        ]);
    }

    /** Assign the set of roles for a user (comma-serialised). */
    public function setRoles(Request $request, User $user): JsonResponse
    {
        $data = $request->validate([
            'roles' => ['present', 'array'],
            'roles.*' => ['string', 'in:'.implode(',', Permissions::ROLE_NAMES)],
        ]);

        $user->role = Permissions::serializeRoles($data['roles'] ?: ['customer']);
        $user->save();

        return response()->json(['role' => $user->role, 'roles' => $user->roles()]);
    }
}
