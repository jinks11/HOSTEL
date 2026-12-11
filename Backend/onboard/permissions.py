"""
Role- and ownership-based DRF permission classes for Landlord ('SuperAdmin') and Student ('student') users.
"""

from rest_framework.permissions import BasePermission, SAFE_METHODS

class IsLandlordUser(BasePermission):
    """Grant access to superusers, users with role='SuperAdmin', or members of the 'Landlord' group."""
    def has_permission(self, request, view):
        # Allow if user is authenticated AND any of:
        # - is superuser (admin)
        # - has role 'SuperAdmin' (landlord role field)
        # - belongs to 'Landlord' group
        user = getattr(request, 'user', None)
        if not user or not getattr(user, 'is_authenticated', False):
            return False
        if getattr(user, 'is_superuser', False):
            return True
        if getattr(user, 'role', None) == 'SuperAdmin':
            return True
        return user.groups.filter(name='Landlord').exists()
    
    
class IsStudentUser(BasePermission):
    """Grant access to authenticated users with role='student' or membership in the 'Tenant' group."""
    def has_permission(self, request, view):
        # Allow authenticated users who are either explicitly tagged as students
        # via role, or belong to the Tenant group.
        user = getattr(request, 'user', None)
        if not user or not getattr(user, 'is_authenticated', False):
            return False
        if getattr(user, 'role', None) == 'student':
            return True
        return user.groups.filter(name='Tenant').exists()
    
class IsLandlordOrReadOnly(BasePermission):
    """
    Landlords can do anything. Students can only view.
    """
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return request.user and request.user.is_authenticated and request.user.groups.filter(name='Landlord').exists()
    
class IsOwnerOrAdmin(BasePermission):
    """
    Object-level permission to only allow owners of an object or admins to edit it.
    """
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return request.user and request.user.is_authenticated
    
    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        return getattr(obj, 'landlord', None) == request.user or request.user.is_staff or request.user.is_superuser