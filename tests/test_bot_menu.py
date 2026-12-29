import pytest

from app.bot import (
    MENU_LABELS,
    _normalize_order_channel,
    _positive_integer,
    main_menu,
    membership_keyboard,
)


@pytest.mark.parametrize("language", ["uz", "rus", "eng"])
def test_main_menu_keeps_referral_and_has_no_mini_app_button(language: str) -> None:
    keyboard = main_menu(language).keyboard
    labels = [button.text for row in keyboard for button in row]

    assert MENU_LABELS["referral"][language] in labels
    assert MENU_LABELS["new_order"][language] == "OPEN"
    assert "OPEN" in labels
    assert keyboard[0][0].text == MENU_LABELS["earn_upcoins"][language]
    assert MENU_LABELS["buy_coin"][language] in labels
    assert MENU_LABELS["buy_coin"]["uz"] == "💎 UPcoin sotib olish"
    assert MENU_LABELS["earn_upcoins"]["uz"] == "💸 UPcoin ishlash"
    assert all("Mini App" not in label for label in labels)


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("@example_channel", "@example_channel"),
        ("https://t.me/example_channel", "@example_channel"),
        ("t.me/example_channel/", "@example_channel"),
        ("private invite link", None),
        ("@bad", None),
    ],
)
def test_order_channel_input_accepts_public_channel_names(value, expected) -> None:
    assert _normalize_order_channel(value) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [("1", 1), (" 20 ", 20), ("0", None), ("-1", None), ("1.5", None)],
)
def test_order_numeric_input_requires_positive_integers(value, expected) -> None:
    assert _positive_integer(value) == expected


def test_membership_keyboard_lists_channels_then_inline_check() -> None:
    keyboard = membership_keyboard("uz", ["@first_channel", "@second_group"])

    assert [row[0].url for row in keyboard.inline_keyboard[:2]] == [
        "https://t.me/first_channel",
        "https://t.me/second_group",
    ]
    assert keyboard.inline_keyboard[-1][0].callback_data == "check_membership"
    assert keyboard.inline_keyboard[-1][0].text == MENU_LABELS["check_membership"]["uz"]
