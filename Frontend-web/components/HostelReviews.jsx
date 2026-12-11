import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../contexts/ThemeContext";
import { deleteHostelReview, getApiError, getHostelReviews, putHostelReview } from "../lib/api";
import { FormButton, FormField, formStyles } from "./FormControls";
import { showConfirm } from "../lib/dialogs";

const RATING_OPTIONS = [1, 2, 3, 4, 5];

export default function HostelReviews({ hostelId, onSummary }) {
  const { colors } = useTheme();
  const [reviews, setReviews] = useState([]);
  const [ownReview, setOwnReview] = useState(null);
  const [canReview, setCanReview] = useState(false);
  const [nextPage, setNextPage] = useState(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [working, setWorking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const showPage = (data, page) => {
    setReviews((previous) => page === 1 ? data.results : [...previous, ...data.results]);
    setNextPage(data.next ? page + 1 : null);
    setCanReview(data.can_review);
    if (page === 1) {
      setOwnReview(data.own_review);
      setRating(data.own_review?.rating ?? 0);
      setComment(data.own_review?.comment ?? "");
    }
    onSummary({ rating: data.rating, review_count: data.review_count });
  };

  useEffect(() => {
    let active = true;
    getHostelReviews(hostelId)
      .then(({ data }) => { if (active) showPage(data, 1); })
      .catch((failure) => { if (active) setError(getApiError(failure, "Could not load reviews.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [hostelId, onSummary]);

  const loadPage = async (page) => {
    const { data } = await getHostelReviews(hostelId, page);
    showPage(data, page);
  };

  const run = async (action) => {
    setError("");
    setNotice("");
    setWorking(true);
    try {
      await action();
    } catch (failure) {
      setError(getApiError(failure, "Could not update reviews. Please try again."));
    } finally {
      setWorking(false);
    }
  };

  const remove = () => showConfirm(
    "Delete your review?",
    "Your rating and comment will be removed.",
    () => run(async () => {
      await deleteHostelReview(hostelId);
      await loadPage(1);
      setNotice("Review deleted.");
    }),
    { confirmText: "Delete", destructive: true },
  );

  const card = [formStyles.card, { backgroundColor: colors.card, borderColor: colors.border }];
  const body = [formStyles.body, { color: colors.textMuted }];
  const heading = [formStyles.heading, { color: colors.textDark }];

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={heading}>Tenant reviews</Text>
      {loading && <ActivityIndicator accessibilityLabel="Loading reviews" color={colors.primary} />}
      {error ? <Text accessibilityRole="alert" style={formStyles.error}>{error}</Text> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={body}>{notice}</Text> : null}
      {!loading && !reviews.length && !error && <Text style={body}>No reviews yet.</Text>}
      {!loading && !canReview && !error && !ownReview && (
        <Text style={body}>Tenants can review this property after paying for a booking here.</Text>
      )}
      {canReview && (
        <View style={card}>
          <Text style={heading}>{ownReview ? "Edit your review" : "Write a review"}</Text>
          <Text style={body}>Rating</Text>
          <View style={formStyles.row} accessibilityRole="radiogroup">
            {RATING_OPTIONS.map((option) => (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ checked: rating === option, disabled: working }}
                accessibilityLabel={`${option} out of 5 stars`}
                disabled={working}
                onPress={() => setRating(option)}
                style={[
                  styles.rating,
                  { backgroundColor: rating === option ? colors.primary : colors.inputBackground, borderColor: colors.border },
                ]}
              >
                <Text style={{ color: rating === option ? "#fff" : colors.textDark }}>{option}</Text>
              </Pressable>
            ))}
          </View>
          <FormField label="Comment (optional)" value={comment} onChangeText={setComment} maxLength={1000} multiline editable={!working} />
          <View style={formStyles.row}>
            <FormButton label={ownReview ? "Save changes" : "Publish review"} disabled={working || rating === 0}
              onPress={() => run(async () => {
                await putHostelReview(hostelId, { rating, comment: comment.trim() });
                await loadPage(1);
                setNotice("Review saved.");
              })} />
            {ownReview && <FormButton label="Delete review" secondary disabled={working} onPress={remove} />}
          </View>
        </View>
      )}
      {ownReview && !canReview && <FormButton label="Delete your review" secondary disabled={working} onPress={remove} />}
      {reviews.map((review) => (
        <View style={card} key={review.id}>
          <Text style={heading}>{review.rating} / 5</Text>
          <Text style={body}>{review.id === ownReview?.id ? "Your review" : "Verified booking"}</Text>
          {review.comment ? <Text style={[formStyles.body, { color: colors.textDark }]}>{review.comment}</Text> : null}
        </View>
      ))}
      {nextPage && <FormButton label="Load more reviews" secondary disabled={working} onPress={() => run(() => loadPage(nextPage))} />}
      {!loading && error && !reviews.length && <FormButton label="Reload reviews" secondary disabled={working} onPress={() => run(() => loadPage(1))} />}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12, marginTop: 24 },
  rating: { minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center", borderRadius: 8, borderWidth: 1 },
});
