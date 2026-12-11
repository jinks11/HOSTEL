from django.urls import path
from ..views import *
from onboard.API.room_management import TenantRenewalDecision

urlpatterns = [
    # Create / list for applicants
    path("apply/", ApplicationCreateView.as_view(), name="application_create"),
    path("my-applications/", UserApplicationListView.as_view(), name="user_applications"),
    path("group-applications/", GroupApplicationListCreateView.as_view(), name="group_applications"),
    path("group-applications/<uuid:pk>/", GroupApplicationDetailView.as_view(), name="group_application_detail"),

    # Landlord / block manager views
    path("landlord/applications/", LandlordApplicationListView.as_view(), name="landlord_applications"),
    path("application/<int:pk>/review/", ApplicationReviewView.as_view(), name="application_review"),
    path("application/<int:pk>/accept/", ApplicationAcceptView.as_view(), name="application_accept"),
    path("application/<int:pk>/decline/", ApplicationDeclineView.as_view(), name="application_decline"),
    path("application/<int:pk>/cancel/", ApplicationCancelView.as_view(), name="application_cancel"),
    path("application/<int:application_id>/applicant-profile/", ApplicantProfileView.as_view(), name="applicant_profile"),

    path("contract-templates/", ContractTemplateListView.as_view(), name="contract_template_list"),
    path("contract-templates/create/", ContractTemplateCreateView.as_view(), name="contract_template_create"),
    path("contract-templates/hostels/<int:pk>/", HostelContractTemplateView.as_view(), name="hostel_contract_template"),

    path("contracts/create/", ContractCreateView.as_view(), name="contract_create"),
    path("contracts/<int:pk>/", ContractDetailView.as_view(), name="contract_detail"),
    path("contracts/<int:pk>/download/", ContractDownloadView.as_view(), name="contract_download"),
    path("contracts/<int:pk>/finalize/", ContractFinalizeView.as_view(), name="contract_finalize"),
    path("contracts/<int:pk>/fill/", ContractFillView.as_view(), name="contract_fill"),
    path("contracts/<int:pk>/pay/", ContractPaymentView.as_view(), name="contract_payment"),

    path("renewals/<int:pk>/decision/", TenantRenewalDecision.as_view(), name="renewal_decision"),

    # Notifications
    path('api/notifications/', NotificationListView.as_view(), name='notification_list'),
    path('api/notifications/mark-read/', NotificationMarkReadView.as_view(), name='notification_mark_read'),
    path('api/notification/count/', NotificationCountView.as_view(), name='notification_count'),

    # Payment initiation and processing
    path('api/payments/initiate/', PaymentInitiateView.as_view(), name='payment_initiate'),
    path('api/payments/webhook/', PaymentWebhookView.as_view(), name='payment_webhook'),
    path('api/payments/verify/<str:reference>/', PaymentVerifyView.as_view(), name='payment_verify'),
    # Accept without trailing slash to avoid redirect in tests
    path('api/payments/verify/<str:reference>', PaymentVerifyView.as_view(), name='payment_verify_noslash'),

    # DEV ONLY - remove in production
    path('api/payments/simulate/<str:reference>/', PaymentSimulateView.as_view(), name='payment_simulate'),

    # Payment history
    path('api/payments/history/', TenantPaymentHistoryView.as_view(), name='payment_history'),
    path('api/payments/landlord/history/', LandlordPaymentHistoryView.as_view(), name='landlord_payment_history'),

    # Financial reports
    path('api/reports/financial/', FinancialReportView.as_view(), name='financial_report'),
    path('api/reports/rent-due/', RentDueReportView.as_view(), name='rent_due_report'),
]