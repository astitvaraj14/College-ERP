"""
Custom permissions for 4-role RBAC enforcement at API level.
"""
from rest_framework.permissions import BasePermission


class IsApproved(BasePermission):
    """User must be approved to access any API."""
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.approval_status == 'APPROVED'
        )


class IsDeveloper(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.approval_status == 'APPROVED'
            and request.user.role == 'DEVELOPER'
        )


class IsAdmin(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.approval_status == 'APPROVED'
            and request.user.role in ('ADMIN', 'DEVELOPER')
        )


class IsAdminOnly(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.approval_status == 'APPROVED'
            and request.user.role == 'ADMIN'
        )


class IsTeacher(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.approval_status == 'APPROVED'
            and request.user.role == 'TEACHER'
        )


class IsTeacherOrAdmin(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.approval_status == 'APPROVED'
            and request.user.role in ('TEACHER', 'ADMIN', 'DEVELOPER')
        )


class IsStudent(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.approval_status == 'APPROVED'
            and request.user.role == 'STUDENT'
        )
