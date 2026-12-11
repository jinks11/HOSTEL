from django.urls import path
from .views import *

from .room_management import (
    ManagedBedAssignment, ManagedBedDetail, ManagedBedList, ManagedHostelDetail,
    ManagedContractRenewal, ManagedHostelList, ManagedMoveOut, ManagedRoomDetail, ManagedRoomList,
)

from .hostel_reviews import HostelReviewsView

from .caretaker import (
    CaretakerAnnouncementsView, CaretakerApplicationListView, CaretakerApplicationRecommendView,
    CaretakerDashboardView, CaretakerInvitationAcceptView, CaretakerInvitationCancelView,
    CaretakerInvitationCreateView, CaretakerInvitationListView, CaretakerMaintenanceDetailView,
    CaretakerMaintenanceView, CaretakerOccupancyView,
)

from .preferences import NotificationPreferencesView, PushDeviceView

urlpatterns = [
    path('api/profile/push-device/', PushDeviceView.as_view(), name='push_device'),
    path('api/profile/notification-preferences/', NotificationPreferencesView.as_view(), name='notification_preferences'),
    path('api/caretaker/dashboard/', CaretakerDashboardView.as_view(), name='caretaker_dashboard'),
    path('api/caretaker/occupancy/', CaretakerOccupancyView.as_view(), name='caretaker_occupancy'),
    path('api/caretaker/hostels/<int:pk>/maintenance/', CaretakerMaintenanceView.as_view(), name='caretaker_maintenance'),
    path('api/caretaker/hostels/<int:pk>/maintenance/<int:report_id>/', CaretakerMaintenanceDetailView.as_view(), name='caretaker_maintenance_detail'),
    path('api/caretaker/hostels/<int:pk>/announcements/', CaretakerAnnouncementsView.as_view(), name='caretaker_announcements'),
    # Caretaker invitation flow
    path('api/caretaker/hostels/<int:pk>/invitations/', CaretakerInvitationCreateView.as_view(), name='caretaker_invitation_create'),
    path('api/caretaker/hostels/<int:pk>/invitations/list/', CaretakerInvitationListView.as_view(), name='caretaker_invitation_list'),
    path('api/caretaker/hostels/<int:pk>/invitations/<int:invitation_id>/cancel/', CaretakerInvitationCancelView.as_view(), name='caretaker_invitation_cancel'),
    path('api/caretaker/invitations/<uuid:token>/accept/', CaretakerInvitationAcceptView.as_view(), name='caretaker_invitation_accept'),
    # Caretaker application review
    path('api/caretaker/applications/', CaretakerApplicationListView.as_view(), name='caretaker_application_list'),
    path('api/caretaker/applications/<int:application_id>/recommend/', CaretakerApplicationRecommendView.as_view(), name='caretaker_application_recommend'),
    path('api/hostel_block/<int:pk>/reviews/', HostelReviewsView.as_view(), name='hostel_reviews'),
    path('api/room-management/', ManagedHostelList.as_view(), name='managed_hostel_list'),
    path('api/room-management/<int:pk>/', ManagedHostelDetail.as_view(), name='managed_hostel_detail'),
    path('api/room-management/<int:pk>/rooms/', ManagedRoomList.as_view(), name='managed_room_list'),
    path('api/room-management/<int:pk>/rooms/<int:room_id>/', ManagedRoomDetail.as_view(), name='managed_room_detail'),
    path('api/room-management/<int:pk>/rooms/<int:room_id>/beds/', ManagedBedList.as_view(), name='managed_bed_list'),
    path('api/room-management/<int:pk>/beds/<int:bed_id>/', ManagedBedDetail.as_view(), name='managed_bed_detail'),
    path('api/room-management/<int:pk>/assignments/<int:application_id>/', ManagedBedAssignment.as_view(), name='managed_bed_assignment'),
    path('api/room-management/<int:pk>/tenancies/<int:application_id>/move-out/', ManagedMoveOut.as_view(), name='managed_move_out'),
    path('api/room-management/<int:pk>/tenancies/<int:application_id>/renewals/', ManagedContractRenewal.as_view(), name='managed_contract_renewal'),
    # Public list (for students/visitors to browse all hostels)
    path('api/hostel_blocks/', HostelBlockListView.as_view(), name='api_hostel_blocks'),
    # Landlord-only list (for landlords to see their own hostels)
    path('api/my_hostel_blocks/', LandlordHostelBlockListView.as_view(), name='api_my_hostel_blocks'),
    # MVP NOTE: Room and Bedspace routes commented out - using simple block-level tracking
    # path('api/hostel_blocks/<int:block_id>/rooms/', RoomListView.as_view(), name='api_rooms'),
    # path('api/rooms/<int:room_id>/bedspaces/', BedspaceListView.as_view(), name='api_bedspaces'),

    # Create endpoints (separate paths)
    path('api/hostel_blocks/create/', HostelBlockListCreateView.as_view(), name='api_hostel_blocks_create'),
    # path('api/hostel_blocks/<int:block_id>/rooms/create/', RoomListCreateView.as_view(), name='api_rooms_create'),
    # path('api/rooms/<int:room_id>/bedspaces/create/', BedspaceListCreateView.as_view(), name='api_bedspaces_create'),

    # Details
    path('api/hostel_block/<int:pk>/', HostelBlockDetailView.as_view(), name='api_hostelblock_detail'),
    # path('api/rooms/<int:pk>/', RoomDetailView.as_view(), name='api_room_detail'),
    # path('api/bedspace/<int:pk>/', BedspaceDetailView.as_view(), name='api_bedspace_detail'),

    # Profile
    path('api/profile/', UserProfileView.as_view(), name='api_user_profile'),

    # Onboarding meta
    path('onboarding/options/', OnboardingOptionsView.as_view(), name="onboarding_options"),

    # Registration (matches frontend /api/register/tenant/)
    path('api/register/tenant/', TenantRegisterView.as_view(), name='register_tenant'),
    path('api/register/landlord/', LandlordRegisterView.as_view(), name='register_landlord'),

    # Auth/Passwords
    path('api/auth/change-password/', ChangePasswordView.as_view(), name='change_password'),
    path('api/auth/delete-account/', DeleteAccountView.as_view(), name='delete_account'),
    path('api/token/', CustomTokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('api/me/', CurrentUserView.as_view(), name='current_user'),
    path('api/token/refresh/', CustomTokenRefreshView.as_view(), name='token_refresh'),
    path('api/auth/logout/', LogoutView.as_view(), name='auth_logout'),
    path('api/auth/password-change/', ChangePasswordView.as_view(), name='password_change'),
    path('api/auth/password-reset/', PasswordResetRequestView.as_view(), name='password_reset_request'),
    path('api/auth/password-reset/verify/', PasswordResetVerifyView.as_view(), name='password_reset_verify'),
    path('api/auth/password-reset/confirm/', PasswordResetConfirmView.as_view(), name='password_reset_confirm'),
    path('debug/mail-outbox/', MailOutboxView.as_view(), name='debug_mail_outbox'),

    # Wishlist endpoints
    path('api/wishlist/', WishlistListView.as_view(), name='wishlist_list'),
    path('api/wishlist/add/', WishlistAddView.as_view(), name='wishlist_add'),
    path('api/wishlist/remove/', WishlistRemoveView.as_view(), name='wishlist_remove'),
]