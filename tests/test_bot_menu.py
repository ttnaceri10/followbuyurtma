import pytest

from app.bot import MENU_LABELS, main_menu, membership_keyboard


@pytest.mark.parametrize("language", ["uz", "rus", "eng"])
def test_main_menu_keeps_referral_and_has_no_mini_app_button(language: str) -> None:
    keyboard = main_menu(language).keyboard
    labels = [button.text for row in keyboard for button in row]

    assert MENU_LABELS["referral"][language] in labels
    assert all("Mini App" not in label for label in labels)


def test_membership_keyboard_lists_channels_then_inline_check() -> None:
    keyboard = membership_keyboard("uz", ["@first_channel", "@second_group"])

    assert [row[0].url for row in keyboard.inline_keyboard[:2]] == [
        "https://t.me/first_channel",
        "https://t.me/second_group",
    ]
    assert keyboard.inline_keyboard[-1][0].callback_data == "check_membership"
    assert keyboard.inline_keyboard[-1][0].text == MENU_LABELS["check_membership"]["uz"]
