from django.db.models import Avg, Count, Q
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apply.models import Application, STATUS_PAID
from onboard.models import HostelBlock, HostelReview


class HostelReviewSerializer(serializers.ModelSerializer):
    class Meta:
        model = HostelReview
        fields = ('id', 'rating', 'comment', 'created_at', 'updated_at')
        read_only_fields = ('id', 'created_at', 'updated_at')
        extra_kwargs = {'rating': {'min_value': 1, 'max_value': 5}}


class HostelReviewPagination(PageNumberPagination):
    page_size = 10


def review_summary(queryset):
    summary = queryset.aggregate(rating=Avg('rating'), review_count=Count('pk'))
    return {
        'rating': round(summary['rating'], 1) if summary['rating'] is not None else None,
        'review_count': summary['review_count'],
    }


def can_review(block, user):
    if not user.is_authenticated or block.landlord_id == user.pk:
        return False
    return Application.objects.filter(block=block, applicant=user).filter(
        Q(status=STATUS_PAID) | Q(contract__payment_made=True),
    ).exists()


class HostelReviewsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, pk):
        block = get_object_or_404(HostelBlock, pk=pk)
        reviews = block.reviews.all()
        own_review = reviews.filter(tenant=request.user).first() if request.user.is_authenticated else None
        pagination = HostelReviewPagination()
        page = pagination.paginate_queryset(reviews, request, view=self)
        response = pagination.get_paginated_response(HostelReviewSerializer(page, many=True).data)
        response.data.update({
            **review_summary(reviews),
            'can_review': can_review(block, request.user),
            'own_review': HostelReviewSerializer(own_review).data if own_review else None,
        })
        return response

    def put(self, request, pk):
        block = get_object_or_404(HostelBlock, pk=pk)
        if not can_review(block, request.user):
            raise PermissionDenied("You can review this property after paying for a booking here.")
        serializer = HostelReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        review, created = HostelReview.objects.update_or_create(
            block=block, tenant=request.user,
            defaults={'comment': '', **serializer.validated_data},
        )
        return Response(
            HostelReviewSerializer(review).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

    def delete(self, request, pk):
        if not request.user.is_authenticated:
            raise PermissionDenied("Log in to remove your review.")
        block = get_object_or_404(HostelBlock, pk=pk)
        block.reviews.filter(tenant=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
