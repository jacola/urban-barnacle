import unittest

from backfill_bils import profile_days
from powerrank import add_overtakes, apply_power_floor, parse_directory_names, parse_members, pass_estimate, pass_events, paths_by_title


class BilsTests(unittest.TestCase):
    def test_empty_profile_has_no_observations(self):
        self.assertEqual(profile_days("missing", {}), {})

    def test_import_only_valid_dated_stats_for_requested_player(self):
        profile = {"char_name_lower": "player", "stats": [
            {"date": "2026-12-13", "vita": 100, "mana": 30, "power": 160},
            {"date": "2026-12-14", "vita": 100, "mana": 30, "power": 200},
            {"date": "2026-11-31", "vita": 100, "mana": 30, "power": 160},
        ]}
        self.assertEqual(profile_days("player", profile), {"2026-12-13": [100, 30]})
        with self.assertRaises(ValueError):
            profile_days("other", profile)


class PassEstimateTests(unittest.TestCase):
    def test_prior_power_limits_history_and_current_estimate(self):
        event = {"date": "2026-12-24", "lo": 12055156, "hi": 13068467}
        today = {"estimate": event}
        days = {"2026-12-24": event, "2026-12-12": {"lo": 100, "hi": 200}}
        apply_power_floor(days, today, {"2026-12-13": [3704393, 4365251]})
        self.assertEqual(today["estimate"]["lo"], 12434895)
        self.assertEqual(days["2026-12-24"]["prior_date"], "2026-12-13")
        self.assertEqual(days["2026-12-12"]["lo"], 100)

    def test_carry_stronger_minimum_until_next_measurement(self):
        days = {"01": [100, 10], "02": {"lo": 130, "hi": 150}, "03": {"hi": 145},
                "04": {"lo": 90, "hi": 110}, "05": [80, 10], "06": {"lo": 90, "hi": 120}}
        apply_power_floor(days, None, {})
        self.assertEqual(days["03"]["lo"], 130)
        self.assertNotIn("04", days)
        self.assertEqual(days["06"]["lo"], 100)

    def estimate(self, ranks, powers):
        snapshots = [{"date": f"2026-12-{i:02}", "stats": {"r": {"status": "ok", "power": power}}}
                     for i, power in enumerate(powers, 1)]
        rival = {"name": "Rival", "ranks": [2] * len(ranks)}
        player = {"ranks": ranks, "next": ["r" if rank > 2 else None for rank in ranks],
                  "today": {"rank": ranks[-1], "power": None, "lo": 100, "hi": powers[-1]}}
        players = {"r": rival}
        return pass_estimate(player, players, pass_events(player, players, snapshots))

    def test_first_crossing_not_later_gains(self):
        result = self.estimate([1, 3, 3], [110, 120, 130])
        self.assertEqual((result["lo"], result["hi"], result["gap"]), (110, 120, False))

    def test_missing_ranking_and_first_appearance(self):
        result = self.estimate([1, 0, 3], [110, 120, 130])
        self.assertEqual((result["lo"], result["hi"], result["gap"]), (110, 130, True))
        self.assertEqual(self.estimate([0, 3, 3], [110, 120, 130]),
                         {"name": "Rival", "date": "2026-12-02", "hi": 120})

    def test_no_pass_or_inconsistent_power(self):
        self.assertIsNone(self.estimate([3, 3], [110, 120]))
        self.assertIsNone(self.estimate([2, 3], [110, 120]))
        self.assertIsNone(self.estimate([1, 3], [120, 110]))

    def test_hidden_climber_uses_prior_pass_floor_and_current_visible_ceiling(self):
        players = {key: {"name": key, "ranks": ranks, "next": [None, "a", "a"], "today": None}
                   for key, ranks in {"a": [1, 1, 1], "b": [2, 3, 3], "c": [3, 2, 2]}.items()}
        snapshots = [{"date": f"2026-12-0{i + 1}", "stats": {"a": {"status": "ok", "power": 120 + i}},
                      "rankings": [{"key": key, "rank": rank} for rank, key in enumerate(order, 1)]}
                     for i, order in enumerate(["abc", "acb", "acb"])]
        history = {"a": {}, "b": {"2026-12-01": {"lo": 110, "hi": 120, "start": "2026-11-30", "gap": False}}, "c": {}}
        add_overtakes(history, players, snapshots)
        self.assertEqual(list(history["c"]), ["2026-12-02"])
        event = history["c"]["2026-12-02"]
        self.assertEqual((event["lo"], event["hi"], event["name"]), (110, 121, "b"))


class DirectoryParserTests(unittest.TestCase):
    def test_path_titles_exclude_ambiguous_and_blank_titles(self):
        paths = paths_by_title([
            {"paths": {"poet": [{"title": "Karuna"}, {"title": "Shared"}, {"title": ""}]}},
            {"paths": {"mage": [{"title": "SHARED"}]}},
        ])
        self.assertEqual(paths, {"essence": "poet", "karuna": "poet"})

    def test_alphabet_navigation_is_not_a_character(self):
        page = '<a href="/userfiles/a.html">A</a><a href="http://users.nexustk.com/?name=aeza">Muse aeza</a>'
        self.assertEqual(parse_directory_names(page), {"aeza": {"name": "aeza", "title": "Muse"}})

    def test_member_mark_activity_and_unregistered_icon(self):
        page = ('<span class="big"><LI> Guide: </span>'
                '<a class="link" href="http://users.nexustk.com/?name=brine">Brine (Survivalist - Sam San)</a>'
                '<IMG SRC="buttonred.gif" ALT="Absent"><IMG SRC="Notreg.gif" ALT="Unregistered"><BR>'
                '<a href="http://users.nexustk.com/?name=lapin">Lapin (Sonbae - Il San) "Oh Bother..."</a>'
                '<IMG SRC="buttongreen.gif" ALT="Active"><BR>')
        parsed = parse_members(page)
        self.assertEqual(parsed["brine"], {"name": "Brine", "level_mark": "Sam San", "activity": "absent", "registration": "unregistered"})
        self.assertEqual(parsed["lapin"]["level_mark"], "Il San")
        self.assertEqual(parsed["lapin"]["registration"], "registered")

    def test_standard_promotion_titles_supply_mark_and_path(self):
        for letter, path in (("W", "warrior"), ("R", "rogue"), ("M", "mage"), ("P", "poet")):
            for mark in ("Il San", "Ee San", "Sam San", "Sa San"):
                with self.subTest(mark=mark, path=path):
                    page = f'<a href="http://users.nexustk.com/?name=ohyes">{mark} ({letter}) ohyes</a>'
                    entry = parse_directory_names(page)["ohyes"]
                    self.assertEqual(entry["name"], "ohyes")
                    self.assertEqual(entry["level_mark"], mark)
                    self.assertEqual(entry["path"], path)

    def test_custom_titles_do_not_imply_a_mark(self):
        page = '<a href="http://users.nexustk.com/?name=ohyes">Sa San Fan ohyes</a>'
        self.assertNotIn("level_mark", parse_directory_names(page)["ohyes"])


if __name__ == "__main__":
    unittest.main()
