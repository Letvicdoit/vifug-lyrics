package com.vifug.tv;

import android.app.Activity;
import android.content.ContentValues;
import android.database.Cursor;
import android.media.tv.TvContract;
import android.media.tv.TvInputInfo;
import android.os.Bundle;

/**
 * The step the TV runs when the Vifug TV input is set up. A TV input is chosen
 * through a channel, so this adds the one channel, "Vifug live screen", and
 * finishes. It asks nothing of the person. If the TV does not let an app add a
 * channel, it still finishes cleanly and the app works from the apps list.
 */
public class SetupActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String inputId = getIntent().getStringExtra(TvInputInfo.EXTRA_INPUT_ID);
        try {
            if (inputId != null && !hasChannel(inputId)) {
                ContentValues v = new ContentValues();
                v.put(TvContract.Channels.COLUMN_INPUT_ID, inputId);
                v.put(TvContract.Channels.COLUMN_TYPE, TvContract.Channels.TYPE_OTHER);
                v.put(TvContract.Channels.COLUMN_SERVICE_TYPE, TvContract.Channels.SERVICE_TYPE_AUDIO_VIDEO);
                v.put(TvContract.Channels.COLUMN_DISPLAY_NUMBER, "1");
                v.put(TvContract.Channels.COLUMN_DISPLAY_NAME, "Vifug live screen");
                v.put(TvContract.Channels.COLUMN_ORIGINAL_NETWORK_ID, 1);
                v.put(TvContract.Channels.COLUMN_TRANSPORT_STREAM_ID, 1);
                v.put(TvContract.Channels.COLUMN_SERVICE_ID, 1);
                getContentResolver().insert(TvContract.Channels.CONTENT_URI, v);
            }
        } catch (RuntimeException e) {
            // No permission to write channels on this TV: nothing more to do.
        }
        setResult(RESULT_OK);
        finish();
    }

    private boolean hasChannel(String inputId) {
        try (Cursor c = getContentResolver().query(
                TvContract.buildChannelsUriForInput(inputId), new String[] {TvContract.Channels._ID}, null, null, null)) {
            return c != null && c.getCount() > 0;
        }
    }
}
