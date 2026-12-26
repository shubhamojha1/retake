defmodule Retake.Providers.Adapters.ElevenLabsTest do
  use ExUnit.Case, async: true

  alias Retake.Providers.Adapters
  alias Retake.Providers.Adapters.ElevenLabs
  alias Retake.Providers.Provider

  @wav "RIFF" <> <<36::little-32>> <> "WAVE" <> "fmt " <> :binary.copy(<<0>>, 24)

  defp provider(options \\ %{}) do
    base = %{"model" => "eleven_v4", "voice" => "voice1", "stability" => 0.5}

    %Provider{
      name: "elevenlabs",
      capability: :tts,
      adapter: "elevenlabs",
      options: Map.merge(base, options)
    }
  end

  defp serve(status \\ 200, body) do
    test = self()

    Req.Test.stub(ElevenLabs, fn conn ->
      {:ok, raw, conn} = Plug.Conn.read_body(conn)
      send(test, {:request, conn, Jason.decode!(raw)})
      conn |> Plug.Conn.put_status(status) |> Req.Test.json(body)
    end)
  end

  # Each character takes 0.1 s.
  defp reply(text) do
    letters = String.graphemes(text)

    %{
      "audio_base64" => Base.encode64(@wav),
      "alignment" => %{
        "characters" => letters,
        "character_start_times_seconds" => Enum.map(0..(length(letters) - 1), &(&1 / 10)),
        "character_end_times_seconds" => Enum.map(1..length(letters), &(&1 / 10))
      }
    }
  end

  defp call(text, provider \\ provider()) do
    ElevenLabs.call(
      provider,
      "secret-key",
      ElevenLabs.normalize_request(provider, %{"text" => text})
    )
  end

  test "sends the text, the model and the settings, and returns the audio and the words" do
    assert Adapters.fetch("elevenlabs") == {:ok, ElevenLabs}
    text = "[calm] It's DNS - at 14:00."
    serve(reply(text))

    assert {:ok, {:binary, @wav, "wav"}, usage} = call(text)
    assert usage.units == %{"characters" => String.length(text)}

    assert usage.details["words"] == [
             %{"text" => "It's", "start_ms" => 700, "end_ms" => 1100},
             %{"text" => "DNS", "start_ms" => 1200, "end_ms" => 1500},
             %{"text" => "at", "start_ms" => 1800, "end_ms" => 2000},
             %{"text" => "14:00.", "start_ms" => 2100, "end_ms" => 2700}
           ]

    assert_received {:request, conn, body}
    assert conn.request_path == "/v1/text-to-speech/voice1/with-timestamps"
    assert conn.query_string == "output_format=wav_24000"
    assert Plug.Conn.get_req_header(conn, "xi-api-key") == ["secret-key"]

    assert body == %{
             "text" => text,
             "model_id" => "eleven_v4",
             "voice_settings" => %{"stability" => 0.5}
           }
  end

  test "a reply without times has no details, and the price of the plan gives the cost" do
    serve(%{"audio_base64" => Base.encode64(@wav), "alignment" => nil})

    assert {:ok, _audio, usage} = call("Hello", provider(%{"usd_per_1000_characters" => 0.2}))
    refute Map.has_key?(usage, :details)
    assert_in_delta usage.cost_usd, 0.001, 1.0e-9
  end

  test "an error has the reason of the service and not the key" do
    serve(401, %{"detail" => %{"status" => "invalid_api_key", "message" => "bad secret-key"}})
    assert call("Hello") == {:error, {:http, 401, "bad [redacted]"}}
  end

  test "refuses a voice name, audio that is not a WAV file, and a blank text" do
    assert {:error, {:bad_provider_config, message}} = call("Hi", provider(%{"voice" => "A b"}))
    assert message =~ "not its name"

    serve(%{"audio_base64" => Base.encode64("mp3")})
    assert {:error, {:unexpected_response, _}} = call("Hi")
    assert {:error, {:bad_request, _}} = call(" ")
  end

  test "normalize_request/2 is stable, and a setting changes the request" do
    once = ElevenLabs.normalize_request(provider(), %{"text" => "Hi"})
    assert ElevenLabs.normalize_request(provider(), once) == once

    refute ElevenLabs.normalize_request(provider(%{"stability" => 0.2}), %{"text" => "Hi"}) ==
             once
  end
end
